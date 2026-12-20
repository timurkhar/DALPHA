from __future__ import annotations

from collections.abc import Callable
from contextlib import AbstractContextManager
from typing import Any

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool


class TwitterAPIWebhookResponse(BaseModel):
    ok: bool
    delivery_id: int
    tweet_count: int
    inserted_count: int
    duplicate_count: int
    skipped_count: int
    status: str
    trace_id: str | None = None


class TwitterAPIWebhookStatusResponse(BaseModel):
    ok: bool
    status: dict[str, Any]


def create_twitterapi_ingress_router(
    *,
    settings_ref: Callable[[], Any],
    db_ref: Callable[[], Any],
    authorize: Callable[..., None],
    enforce_rate_limit: Callable[..., None],
    new_trace_id_ref: Callable[[], str],
    trace_span_ref: Callable[..., AbstractContextManager[Any]],
    safe_span_update_ref: Callable[..., None],
    payload_sha256_ref: Callable[[Any], str],
) -> APIRouter:
    """Build durable TwitterAPI delivery ingress and status routes."""

    router = APIRouter(prefix="/webhooks/twitterapi")

    @router.post("/tweet", response_model=TwitterAPIWebhookResponse)
    async def twitterapi_tweet_webhook(
        request: Request,
        x_api_key: str | None = Header(default=None),
        x_webhook_token: str | None = Header(default=None),
        x_agent_internal_token: str | None = Header(default=None),
        x_scrapebadger_delivery_id: str | None = Header(default=None),
        token: str | None = None,
    ) -> TwitterAPIWebhookResponse:
        """Durably accept TwitterAPI.io input; normalization runs out of request."""
        settings = settings_ref()
        enforce_rate_limit("twitterapi-webhook", request, limit=60, window_seconds=60)
        authorize(
            settings,
            x_api_key=x_api_key,
            x_webhook_token=x_webhook_token,
            x_agent_internal_token=x_agent_internal_token,
            token=token,
        )
        trace_id = new_trace_id_ref()
        from agent_analysis.feed_control import feed_control_payload, get_feed_stream_control

        feed_control = feed_control_payload(
            get_feed_stream_control(db_ref()),
            pipeline_paused=settings.agent_analysis_pipeline_paused,
            webhook_ingest_paused=settings.twitterapi_webhook_ingest_paused,
        )
        if not feed_control["ingest_allowed"]:
            return TwitterAPIWebhookResponse(
                ok=True,
                delivery_id=0,
                tweet_count=0,
                inserted_count=0,
                duplicate_count=0,
                skipped_count=0,
                status="feed_stopped",
                trace_id=trace_id,
            )
        try:
            payload = await request.json()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid JSON body") from exc
        if not isinstance(payload, dict):
            raise HTTPException(status_code=400, detail="Webhook body must be a JSON object")

        db_path = db_ref()
        delivery_id = x_scrapebadger_delivery_id or request.headers.get("X-Delivery-Id")
        with trace_span_ref(
            settings,
            "http.twitterapi.tweet_webhook",
            trace_id=trace_id,
            input={"delivery_id": delivery_id, "payload_sha256": payload_sha256_ref(payload)},
        ) as span:
            from agent_analysis.twitterapi_webhook import accept_webhook_payload

            try:
                result = await run_in_threadpool(
                    accept_webhook_payload,
                    db_path,
                    payload=payload,
                    delivery_id=delivery_id,
                    remote_addr=request.client.host if request.client else None,
                    user_agent=request.headers.get("User-Agent"),
                    trace_id=trace_id,
                )
            except Exception as exc:
                # A 2xx response is only valid after the raw provider payload is
                # committed. Returning 503 preserves the provider retry contract.
                raise HTTPException(
                    status_code=503,
                    detail=f"Webhook durable acceptance unavailable: {type(exc).__name__}",
                ) from exc
            safe_span_update_ref(
                span,
                output={
                    "delivery_id": result.delivery_id,
                    "status": result.status,
                    "inserted_count": result.inserted_count,
                    "duplicate_count": result.duplicate_count,
                },
            )
        return TwitterAPIWebhookResponse(
            ok=True,
            delivery_id=result.delivery_id,
            tweet_count=result.tweet_count,
            inserted_count=result.inserted_count,
            duplicate_count=result.duplicate_count,
            skipped_count=result.skipped_count,
            status=result.status,
            trace_id=result.trace_id or trace_id,
        )

    @router.get("/status", response_model=TwitterAPIWebhookStatusResponse)
    def twitterapi_webhook_status(
        x_webhook_token: str | None = Header(default=None),
        x_agent_internal_token: str | None = Header(default=None),
        hours: int = 24,
        top_limit: int = 30,
    ) -> TwitterAPIWebhookStatusResponse:
        """Return protected webhook/tweet/media status for production smoke checks."""
        settings = settings_ref()
        authorize(
            settings,
            x_api_key=None,
            x_webhook_token=x_webhook_token,
            x_agent_internal_token=x_agent_internal_token,
            token=None,
        )
        from agent_analysis.twitterapi_webhook import webhook_status

        return TwitterAPIWebhookStatusResponse(
            ok=True,
            status=webhook_status(
                db_ref(),
                hours=max(1, min(hours, 168)),
                top_limit=max(1, min(top_limit, 200)),
            ),
        )

    return router
