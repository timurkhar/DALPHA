"use server";

import { createHash } from "node:crypto";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { participantGatewayRequest } from "@/lib/participant-api";
import { getParticipantAuth, readParticipantSession } from "@/lib/participant-auth";
import {
  isPayoutAddressSaveStatus,
  isPostUrlShapeValid,
  parsePayoutAddress,
  parsePostClaim,
  payoutAddressFailureStatus,
  postClaimFailureStatus,
  SOLANA_ADDRESS_SHAPE,
  type PayoutAddressSaveResult,
  type PostClaimSubmitResult,
} from "@/lib/participant-contract";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** An X token this close to expiry would lapse while the read API verifies it. */
const X_TOKEN_MIN_REMAINING_MS = 15_000;
const ATTEMPT_WINDOW_MS = 10 * 60_000;
const ATTEMPTS_PER_WINDOW = 6;
/** The gateway's own upstream read timeout is 90s (TwitterAPI + one budgeted LLM call); ours must cover it. */
const POST_CLAIM_TIMEOUT_MS = 95_000;

/**
 * Saves the payout address from `/me`. Every attempt that reaches the read API
 * costs one X `users/me` verification, so malformed input, a missing or
 * expired X token and rapid repeats are answered here without a call.
 * Tokens never leave the server.
 */
export async function savePayoutAddress(input: { address: string; requestId: string }): Promise<PayoutAddressSaveResult> {
  const address = typeof input?.address === "string" ? input.address.trim() : "";
  const requestId = typeof input?.requestId === "string" ? input.requestId.trim().toLowerCase() : "";
  // A malformed request id is a broken form state; a reload issues a new one.
  if (!UUID_V4.test(requestId)) return { status: "save_reload_required" };
  if (!SOLANA_ADDRESS_SHAPE.test(address)) return { status: "invalid_solana_address" };

  const auth = getParticipantAuth();
  if (!auth) return { status: "save_unavailable" };
  const requestHeaders = await headers();
  const session = await readParticipantSession(requestHeaders);
  if (!session) return { status: "participant_session_invalid" };

  let xAccessToken: string | null = null;
  try {
    const token = await auth.api.getAccessToken({ body: { providerId: "twitter" }, headers: requestHeaders });
    const expiresAt = token.accessTokenExpiresAt ? new Date(token.accessTokenExpiresAt).getTime() : null;
    if (token.accessToken && (expiresAt === null || expiresAt - Date.now() > X_TOKEN_MIN_REMAINING_MS)) {
      xAccessToken = token.accessToken;
    }
  } catch {
    // No stored X token for this session: the participant has to sign in again.
  }
  if (!xAccessToken) return { status: "x_reauth_required" };
  if (!takeAttempt(session.session.token)) return { status: "save_unavailable" };

  const result = await participantGatewayRequest<{
    status?: unknown;
    payoutAddress?: unknown;
    pendingPayoutAddress?: unknown;
    effectiveAt?: unknown;
  }>({
    body: { address, requestId },
    method: "POST",
    path: "/api/public/v1/participant/payout-address",
    sessionToken: session.session.token,
    timeoutMs: 20_000,
    xAccessToken,
  });
  if (result.ok && isPayoutAddressSaveStatus(result.data?.status)) {
    revalidatePath("/me");
    const handle = session.user.xUsername?.replace(/^@/, "").trim();
    if (handle) revalidatePath(`/me/${encodeURIComponent(handle)}`);
    return {
      effectiveAt: typeof result.data.effectiveAt === "string" ? result.data.effectiveAt : null,
      payoutAddress: parsePayoutAddress(result.data.payoutAddress),
      pendingPayoutAddress: parsePayoutAddress(result.data.pendingPayoutAddress),
      status: result.data.status,
    };
  }
  // Known codes pass through; the extra read-API and gateway codes become a
  // generic retry or reload state. The page never shows a code.
  if (!result.ok) return { status: payoutAddressFailureStatus(result.code) };
  return { status: "save_unavailable" };
}

/**
 * Submits one X post URL from `/me`. The gateway checks the switch, the URL
 * shape, the participant's own rolling limits and the global daily budget
 * before any paid TwitterAPI/LLM call runs, then settles the row as
 * accepted, rejected or duplicate. Its upstream read timeout is 90s; a
 * slower answer comes back here as `participant_upstream_unavailable`
 * (or a raw network timeout), and the one retry below reuses the same
 * request id so it replays the stored answer instead of paying twice.
 */
export async function submitPostClaim(input: { url: string; requestId: string }): Promise<PostClaimSubmitResult> {
  const url = typeof input?.url === "string" ? input.url.trim() : "";
  const requestId = typeof input?.requestId === "string" ? input.requestId.trim().toLowerCase() : "";
  if (!UUID_V4.test(requestId)) return { status: "post_reload_required" };
  if (!isPostUrlShapeValid(url)) return { status: "post_url_invalid" };

  const auth = getParticipantAuth();
  if (!auth) return { status: "post_submission_unavailable" };
  const requestHeaders = await headers();
  const session = await readParticipantSession(requestHeaders);
  if (!session) return { status: "participant_session_invalid" };

  const attempt = () => participantGatewayRequest<{ status?: unknown; reasonCode?: unknown; claim?: unknown }>({
    body: { requestId, url },
    method: "POST",
    path: "/api/public/v1/participant/post-claims",
    sessionToken: session.session.token,
    timeoutMs: POST_CLAIM_TIMEOUT_MS,
  });

  let result = await attempt();
  if (!result.ok && (result.status === null || result.code === "participant_upstream_unavailable")) {
    result = await attempt();
  }

  if (result.ok && (result.data?.status === "accepted" || result.data?.status === "rejected" || result.data?.status === "duplicate")) {
    const claim = parsePostClaim(result.data.claim);
    if (claim) {
      revalidatePath("/me");
      const handle = session.user.xUsername?.replace(/^@/, "").trim();
      if (handle) revalidatePath(`/me/${encodeURIComponent(handle)}`);
      return {
        claim,
        reasonCode: typeof result.data.reasonCode === "string" ? result.data.reasonCode : null,
        status: result.data.status,
      };
    }
  }
  if (!result.ok) {
    return {
      retryAfterSeconds: result.code === "post_claim_rate_limited" ? retryAfterSeconds(result.detail) : null,
      status: postClaimFailureStatus(result.code),
    };
  }
  return { status: "post_submission_unavailable" };
}

/** An optional additive retry hint on the rate-limit error; absent on today's read API. */
function retryAfterSeconds(detail: Record<string, unknown> | null): number | null {
  if (!detail) return null;
  const seconds = detail.retryAfterSeconds;
  if (typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0) return Math.round(seconds);
  const retryAt = typeof detail.retryAt === "string" ? Date.parse(detail.retryAt) : Number.NaN;
  return Number.isFinite(retryAt) ? Math.max(0, Math.round((retryAt - Date.now()) / 1000)) : null;
}

type AttemptLog = Map<string, number[]>;

const attemptHolder = globalThis as typeof globalThis & { __dalphaPayoutAddressAttempts?: AttemptLog };
const attempts: AttemptLog = attemptHolder.__dalphaPayoutAddressAttempts ??= new Map();

/** At most a few save attempts per session per window, per process. Keyed by a hash, never the token. */
function takeAttempt(sessionToken: string): boolean {
  const now = Date.now();
  for (const [key, times] of attempts) {
    if (times.every((time) => now - time >= ATTEMPT_WINDOW_MS)) attempts.delete(key);
  }
  const key = createHash("sha256").update(sessionToken).digest("hex");
  const recent = (attempts.get(key) ?? []).filter((time) => now - time < ATTEMPT_WINDOW_MS);
  if (recent.length >= ATTEMPTS_PER_WINDOW) {
    attempts.set(key, recent);
    return false;
  }
  attempts.set(key, [...recent, now]);
  return true;
}
