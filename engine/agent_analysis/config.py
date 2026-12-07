from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8-sig",
        extra="ignore",
        populate_by_name=True,
    )

    app_env: str = "local"
    # Split API deployments run schema changes as an explicit release unit.
    # Keep legacy/local startup bootstrap on by default, but allow immutable
    # API replicas to start quickly after the migration gate has passed.
    api_schema_bootstrap_on_startup: bool = True
    local_data_dir: Path = Path("./data")
    log_level: str = "info"
    # Git commit the image was built from (baked via APP_GIT_SHA build arg).
    # Surfaced on /health so a deploy can be confirmed live in one call.
    app_git_sha: str = "unknown"
    external_enrichment_enabled: bool = True
    # Production releases apply market queue DDL in the dedicated migration
    # unit. Runtime workers keep this disabled so a rolling worker restart
    # cannot deadlock live queue claims with ALTER/CREATE statements.
    token_market_schema_bootstrap_enabled: bool = True
    # Automatic workers claim only event-time market baselines inside this
    # live zone. Older cold-start jobs remain auditable and require an
    # explicit bounded historical job-id run.
    market_snapshot_live_max_age_hours: int = 6
    agent_internal_api_token: str | None = Field(
        default=None,
        validation_alias=AliasChoices("AGENT_INTERNAL_API_TOKEN", "AGENT_ANALYSIS_API_TOKEN"),
    )
    # Separate second-host principals. Observer cannot lease/submit receipts,
    # dashboard cannot mutate, and executor cannot impersonate observation.
    walpha_onchain_observer_token: str | None = None
    walpha_onchain_executor_token: str | None = None
    walpha_onchain_dashboard_token: str | None = None
    # Separate credential for the bounded local WALPHA Operator MCP. It is
    # accepted only by explicitly selected reads and the separately gated
    # watchlist write subset, never as a general internal API credential.
    walpha_operator_mcp_api_token: str | None = None
    walpha_operator_mcp_writes_enabled: bool = False
    # Dedicated Admin-BFF -> control-API identity assertion key. This is a
    # credential, never an operator-tunable Runtime Control Plane value.
    runtime_config_principal_signing_secret: str | None = None
    # Volume x brain bridge: newest webhook_delivery older than this many hours
    # => /internal/brain/token-context stamps stale=true (the pipeline can
    # sleep while consumers keep querying, so freshness must be explicit).
    brain_context_stale_after_hours: int = Field(
        default=6,
        validation_alias=AliasChoices("BRAIN_CONTEXT_STALE_AFTER_HOURS"),
    )
    pf_volume_check_base_url: str = ""
    pf_volume_check_basic_auth_user: str | None = None
    pf_volume_check_basic_auth_password: str | None = None
    pf_volume_check_timeout_seconds: float = 25.0
    pf_metadata_narrative_base_url: str = ""
    pf_metadata_narrative_api_key: str | None = None
    pf_metadata_narrative_timeout_seconds: float = 4.0
    agent_narrative_outbox_hmac_secret: str | None = None
    trade_control_webhook_hmac_secret: str | None = Field(
        default=None,
        validation_alias=AliasChoices("TRADE_CONTROL_WEBHOOK_HMAC_SECRET", "AGENT_ANALYSIS_WEBHOOK_HMAC_SECRET"),
    )
    trade_control_webhook_max_skew_seconds: int = 300

    twitter_bearer_token: str | None = None
    # Official X API outbound lane. OAuth 1.0a user-context tokens are used for
    # the dedicated WALPHA-owned account so the publisher never handles an X
    # password, TOTP seed, browser cookie or third-party login session.
    x_api_base_url: str = "https://api.x.com"
    x_api_consumer_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("X_API_CONSUMER_KEY", "TWITTER_API_KEY"),
    )
    x_api_consumer_secret: str | None = Field(
        default=None,
        validation_alias=AliasChoices("X_API_CONSUMER_SECRET", "TWITTER_API_SECRET"),
    )
    x_api_access_token: str | None = Field(
        default=None,
        validation_alias=AliasChoices("X_API_ACCESS_TOKEN", "TWITTER_ACCESS_TOKEN"),
    )
    x_api_access_token_secret: str | None = Field(
        default=None,
        validation_alias=AliasChoices("X_API_ACCESS_TOKEN_SECRET", "TWITTER_ACCESS_TOKEN_SECRET"),
    )
    # Encrypted XChat Activity receive lane. The production webhook uses the
    # exported private keys after the provider HMAC succeeds; the PIN is never
    # configuration. OAuth2 fields remain available for the separate stream or
    # native XChat-send path and are not required by the Reward webhook patch.
    x_oauth2_client_id: str = ""
    x_oauth2_client_secret: str | None = None
    x_oauth2_access_token: str | None = None
    x_oauth2_refresh_token: str | None = None
    x_activity_bearer_token: str | None = None
    xchat_private_keys: str | None = None
    xchat_private_keys_encoding: str = "base64"
    xchat_signing_key_version: str = ""
    # Fixed official-account identity for the signed Account Activity endpoint.
    # Provider registration/subscription is the separate activation action.
    x_dm_owned_user_id: str = ""
    x_publication_enabled: bool = False
    x_publication_dry_run: bool = True
    x_publication_owned_actor_key: str = ""
    x_publication_timeout_seconds: float = 15.0
    x_publication_daily_cap: int = 3
    x_publication_max_attempts: int = 1
    x_publication_lease_seconds: int = 120
    twitterapi_io_base_url: str = "https://api.twitterapi.io"
    twitterapi_io_api_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("TWITTERAPI_IO_API_KEY", "TWITTERAPI_API_KEY"),
    )
    fomoscan_api: str | None = Field(default=None, validation_alias=AliasChoices("FOMOSCAN_API", "fomoscan_api"))
    twitterapi_webhook_url: str = "https://app.narrata.xyz/webhooks/twitterapi/tweet"
    twitterapi_webhook_token: str | None = None
    twitterapi_webhook_query_token_enabled: bool = True
    twitterapi_webhook_ingest_paused: bool = False
    twitterapi_websocket_enabled: bool = False
    twitterapi_websocket_url: str = "wss://ws.twitterapi.io/twitter/tweet/websocket"
    twitterapi_websocket_reconnect_seconds: float = 10.0
    twitterapi_rule_tag_prefix: str = "agent-social"
    twitterapi_rule_max_value_len: int = 240
    twitterapi_rule_interval_seconds: float = 3600.0
    twitterapi_rotating_rules_enabled: bool = False
    twitterapi_rotation_respect_watchlist_cadence: bool = True
    twitterapi_rotation_batch_size: int = 100
    twitterapi_rotation_slot_seconds: float = 300.0
    twitterapi_rotation_cycle_seconds: float = 1500.0
    twitterapi_credits_per_tweet: float = 15.0
    twitterapi_usd_per_100k_credits: float = 1.0
    # Slow-cadence accounts with priority >= this floor (founders / top KOLs) are
    # kept always-on instead of rotating off ~80% of the time. Capped at
    # batch_size by priority so a large watchlist can't exceed the provider's
    # rule-count limit. Set to None (or 0 via env) to rotate purely by cadence.
    twitterapi_rotation_always_on_priority_floor: int | None = 90
    scanner_contract_version: str = "scanner-data-lake-v1"
    scanner_readonly_database_url: str | None = None
    scanner_readonly_api_url: str | None = None
    scanner_readonly_api_token: str | None = Field(
        default=None,
        validation_alias=AliasChoices("SCANNER_READONLY_API_TOKEN", "PF_SCANNER_AGENT_READONLY_API_TOKEN"),
    )
    manual_reputation_gmgn_enabled: bool = False
    birdeye_api_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("BIRDEYE_KEY", "BIRDEYE_API_KEY"),
    )
    birdeye_base_url: str = "https://public-api.birdeye.so"
    birdeye_timeout_seconds: float = 12.0
    birdeye_historical_fallback_enabled: bool = True
    birdeye_max_event_distance_seconds: int = 300
    dexpaprika_api_key: str | None = None
    dexpaprika_base_url: str = "https://api.dexpaprika.com"
    dexpaprika_timeout_seconds: float = 12.0
    # Operator decision 2026-09-07: event-time evidence runs on gmgn (primary) and
    # helius; dexpaprika is off by default until its historical endpoint is reliable
    # again. Still a Runtime Control Plane capability gate, so it can be re-enabled live.
    dexpaprika_historical_fallback_enabled: bool = False
    dexpaprika_max_event_distance_seconds: int = 300
    jupiter_api_key: str | None = None
    jupiter_price_base_url: str = "https://api.jup.ag/price/v3"
    jupiter_timeout_seconds: float = 8.0
    jupiter_live_fallback_enabled: bool = True
    moralis_api_key: str | None = None
    moralis_solana_base_url: str = "https://solana-gateway.moralis.io"
    moralis_timeout_seconds: float = 10.0
    moralis_live_fallback_enabled: bool = True
    dexscreener_base_url: str = "https://api.dexscreener.com"
    dexscreener_live_fallback_enabled: bool = True
    solana_live_price_max_event_distance_seconds: int = 180
    solana_live_cache_enabled: bool = True
    solana_live_cache_min_interval_seconds: int = 300
    solana_live_cache_max_interval_seconds: int = 600
    # Provider-backed, chain-qualified NOW/PEAK lifecycle.  This is distinct
    # from future PF/Chainstack streaming and from immutable outcome horizons.
    market_lifecycle_enabled: bool = True
    market_lifecycle_day1_interval_seconds: int = 1200
    market_lifecycle_day2_interval_seconds: int = 3600
    market_lifecycle_mature_interval_seconds: int = 14400
    market_lifecycle_max_age_hours: int = 168
    market_lifecycle_stable_window: int = 5
    market_lifecycle_stable_threshold_pct: float = 10.0
    market_lifecycle_batch_limit: int = 100
    gmgn_live_fallback_enabled: bool = True
    codex_api_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("CODEX_API_KEY", "CODEX_API"),
    )
    codex_graphql_url: str = "https://graph.codex.io/graphql"
    codex_timeout_seconds: float = 12.0
    codex_historical_fallback_enabled: bool = True
    codex_max_event_distance_seconds: int = 300
    codex_negative_cache_ttl_seconds: int = 3600
    codex_monthly_request_limit: int = 10_000
    scanner_import_local_dir: Path = Path("./data/scanner-imports")
    scanner_webhook_hmac_secret: str | None = Field(
        default=None,
        validation_alias=AliasChoices("SCANNER_WEBHOOK_HMAC_SECRET", "AGENT_ANALYSIS_WEBHOOK_HMAC_SECRET"),
    )
    scanner_webhook_max_skew_seconds: int = 300
    # Authenticated producer ingress may arrive in short recorder bursts. Keep
    # this independent from public/API limits so a healthy durable outbox does
    # not dead-letter while still bounding a compromised producer credential.
    scanner_signal_ingest_rate_limit_per_minute: int = 600
    agent_analysis_pipeline_paused: bool = False
    agent_dispatcher_enabled: bool = False
    agent_dispatcher_llm_enabled: bool = False
    agent_dispatcher_max_attempts: int = 5
    agent_dispatcher_lease_seconds: int = 900
    agent_use_langgraph: bool = False
    agent_langgraph_checkpoint_enabled: bool = False
    agent_tool_calling_enabled: bool = False
    agent_tool_calling_max_iterations: int = 5
    agent_memory_proposal_stale_days: int = 30
    # Additive chain-neutral account intelligence. The schema may be present
    # while runtime ingest/UI projection stays dark for a controlled rollout.
    multi_chain_intelligence_enabled: bool = False
    multi_chain_resolution_batch_limit: int = 100
    # Relationship Lifecycle V2. Observation projection is deterministic and
    # may run in shadow. Semantic candidates remain review-only regardless of
    # these flags; Telegram is a separate, deliberately conservative canary.
    relationship_observation_enabled: bool = False
    relationship_candidate_enabled: bool = False
    relationship_profile_v2_enabled: bool = False
    relationship_telegram_enabled: bool = False
    relationship_projection_batch_limit: int = 100
    relationship_projection_lease_seconds: int = 300
    relationship_projection_max_attempts: int = 5
    relationship_telegram_lease_seconds: int = 120
    relationship_telegram_max_attempts: int = 5
    relationship_replay_limit: int = 10_000
    # Optional semantic classifier for authored community perspective. Every
    # call is one bounded post and every result remains review-gated.
    semantic_perspective_enabled: bool = False
    semantic_perspective_batch_limit: int = 3
    semantic_perspective_lookback_hours: int = 48
    semantic_perspective_max_input_chars: int = 12_000
    semantic_perspective_required_route_key: str | None = None
    unknown_term_rising_n: int = 3
    unknown_term_rising_m_handles: int = 2
    unknown_term_daily_job_cap: int = 50
    concept_discovery_web_enabled: bool = False
    concept_discovery_web_daily_cap: int = 50
    concept_discovery_search_calls_per_job: int = 5
    concept_discovery_fetch_calls_per_job: int = 5
    concept_discovery_timeout_seconds: float = 60.0
    provisional_context_limit: int = 10
    narrative_state_maintainer_enabled: bool = False
    space_snapshot_llm_enabled: bool = False
    # This label is surfaced in prepared snapshots even while the optional
    # call is off; keep its default on an active non-MiniMax route family.
    space_snapshot_llm_model: str = "qwen/qwen3.7-plus"
    space_snapshot_prompt_version: str = "space_snapshot_superprompt_v2"
    tavily_api_key: str | None = None
    tavily_base_url: str = "https://api.tavily.com"

    helius_api_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("HELIUS_API_KEY", "HELIUS_RPC_API_KEY", "helius_api_key"),
    )
    helius_rpc_url: str = Field(
        default="https://mainnet.helius-rpc.com/",
        validation_alias=AliasChoices("HELIUS_RPC_URL", "HELIUS_RPC_BASE_URL", "helius_rpc_url"),
    )
    helius_network: str = "mainnet-beta"
    helius_timeout_seconds: float = 20.0
    helius_wallet_asset_limit: int = 20
    helius_transaction_limit: int = 20
    helius_devplan_rpc: str | None = None
    # Single read-only endpoint for on-chain Solana address classification
    # (getMultipleAccounts, jsonParsed). Decision 2026-09-16 makes mint/wallet
    # identity an on-chain fact; free tier is enough. Unset disables the reader
    # and every uncached address stays `unknown` (retryable, never lexical).
    solana_address_class_rpc_url: str | None = Field(
        default=None,
        validation_alias=AliasChoices(
            "SOLANA_ADDRESS_CLASS_RPC_URL",
            "ANKR_API_ENDPOINT_SOL",
            "RPC_DIGI_HELIUS",
            "HELIUS_DEVPLAN_RPC",
            "solana_address_class_rpc_url",
        ),
    )
    # The Ankr key serves Solana JSON-RPC at https://rpc.ankr.com/solana/<key>;
    # the multichain endpoint built from the same key answers -32601 to every
    # Solana method, so the key — not that URL — derives the classifier endpoint.
    ankr_api_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("ANKR_API_KEY", "ankr_api_key"),
    )
    # Helius transaction history was the preferred on-chain price source before
    # GMGN took the primary slot; it is now reached only for the checkpoints GMGN
    # did not resolve. It is off by default because that fallback stopped
    # resolving anything at all: over the six hours to 2026-09-19T03:09Z the lane
    # issued 2233 requests and every one was refused with HTTP 429, contributing
    # zero accepted observations while GMGN served 100% of the accepted market
    # evidence, including the exact event-time valuations. The route is kept, not
    # deleted: turning this back on is a deliberate act once the credential
    # behind HELIUS_DEVPLAN_RPC is known to answer.
    helius_market_enabled: bool = False
    helius_market_transaction_limit: int = 100
    helius_market_window_max_pages: int = 20
    helius_market_parallel_tokens: int = 4
    helius_market_quote_lookback_seconds: int = 60
    helius_market_max_event_distance_seconds: int = 120
    helius_market_future_grace_seconds: int = 120
    helius_monthly_credit_limit: int = 10_000_000
    # SOL/USD is a shared dependency, not per-token evidence.  The dedicated
    # market worker refreshes one current observation periodically, while
    # historical checkpoints reuse any persisted causal quote inside the
    # strict event-time lookback before requesting another one.
    sol_usd_quote_cache_enabled: bool = True
    sol_usd_quote_refresh_seconds: int = 300
    sol_usd_quote_cache_max_age_seconds: int = 600
    binance_market_base_url: str = "https://api.binance.com"
    binance_market_fallback_base_url: str = "https://api.binance.us"
    binance_market_timeout_seconds: float = 8.0
    quick_moonie_rpc: str | None = None
    helius_moonie_rpc: str | None = None
    # Historical name retained for the Solana fallback.  EVM endpoints are
    # chain-specific because the same 0x address is not a global identity.
    alchemy_rpc: str | None = None
    alchemy_eth_rpc: str | None = None
    alchemy_base_rpc: str | None = None
    alchemy_bsc_rpc: str | None = None
    alchemy_arbitrum_rpc: str | None = None
    alchemy_optimism_rpc: str | None = None
    alchemy_polygon_rpc: str | None = None
    chainstack_rpc: str | None = None
    erpc_rpc: str | None = None
    fluxbeam_rpc: str | None = None
    shyft_rpc: str | None = None
    agent_readonly_api_token: str | None = None

    # Robinhood Chain read-only discovery probes. The public endpoints are
    # safe defaults for bounded operator lookups; production monitoring should
    # override RPC with a provider endpoint in .env/Dokploy secrets.
    robinhood_chain_id: int = 4663
    robinhood_rpc_url: str = "https://rpc.mainnet.chain.robinhood.com"
    robinhood_blockscout_url: str = "https://robinhoodchain.blockscout.com"
    robinhood_timeout_seconds: float = 10.0
    # Stored Robinhood producer seam. This is independent from bounded public
    # RPC discovery above and remains fail-closed until explicitly enabled.
    robinhood_market_enabled: bool = False
    robinhood_token_board_public_enabled: bool = False
    robinhood_market_base_url: str = "https://pf-volume.narrata.xyz/api/robinhood-read"
    robinhood_market_api_token: str | None = None
    robinhood_market_timeout_seconds: float = 5.0
    robinhood_market_poll_interval_seconds: float = 5.0
    robinhood_market_batch_limit: int = 500
    robinhood_market_board_limit: int = 100
    robinhood_market_stale_after_seconds: int = 60
    # Solana public market surfaces are gated on the data layer, not only by the
    # public UI route. PUBLIC_TOKEN_BOARD_LAUNCH_MODE activates the page alone,
    # so these two flags are the activation owners for the read API itself and
    # stay fail-closed until a reviewed launch. The names carry the _api_ infix
    # deliberately: PUBLIC_TOKEN_BOARD_ENABLED already belongs to the admin
    # leaderboard proxy, and Settings reads .env directly, so a shared name
    # would let the admin control silently open the public read surface.
    public_token_board_api_enabled: bool = False
    public_token_chart_api_enabled: bool = False
    token_identity_hydration_enabled: bool = False
    # pf-volume is an optional enrichment source, never a required hop for
    # first-touch identity. Production can keep this disabled while the sibling
    # service is under test; direct Helius/Blockscout/Dexscreener reads remain
    # active.
    token_identity_pf_volume_enabled: bool = True

    agent_export_s3_endpoint: str | None = None
    agent_export_s3_region: str | None = None
    agent_export_s3_bucket: str | None = None
    agent_export_s3_access_key_id: str | None = None
    agent_export_s3_secret_access_key: str | None = None
    agent_export_s3_prefix: str = "agent-analysis/"

    agent_analysis_db_url: str = ""
    agent_analysis_postgres_url: str | None = None
    agent_postgres_mirror_schema: str = "agent_app_mirror"
    agent_graph_postgres_schema: str = "agent_graph"
    duckdb_path: Path = Path("./data/agent-analysis.duckdb")

    graph_memory_enabled: bool = False
    graph_memory_provider: str = "falkordb"
    graph_memory_group_id: str = "agent-analysis-prod-v2-768"
    graph_memory_include_observed_relations: bool = True
    graph_memory_include_semantic_episodes: bool = False
    graph_memory_max_source_age_hours: int = 2
    graph_memory_worker_interval_seconds: float = 240.0
    graph_memory_worker_limit: int = 5
    # The deterministic stance graph (FalkorDB, written from FreshFact atoms with no model call).
    # The id is startup identity: one token of letters, digits and underscores, because a hyphen
    # breaks Graphiti's keyword search on newer cores.  It never names the v2 graph above.
    graph_v3_group_id: str = Field(default="walpha_graph_v3", pattern=r"^[A-Za-z0-9_]{1,64}$")
    # Shadow writer: the support worker projects stance runs into the graph above.  Off in code so
    # nothing writes until a release turns it on; turning it off stops writing and changes no reader.
    # Named like graph_memory_include_semantic_episodes because it is the same kind of switch:
    # versioned release wiring that admits one bounded projection lane, not hot runtime policy.
    graph_memory_include_stance_graph: bool = False
    # Which graph the exploratory recall reads: ``legacy`` (Graphiti search on graph_memory_group_id, as
    # before), ``v3`` (subject-keyed stance runs from graph_v3_group_id) or ``off`` (no graph call).
    graph_memory_read_mode: Literal["legacy", "v3", "off"] = "legacy"
    graphiti_uri: str = "falkor://localhost:6379"
    graphiti_username: str | None = None
    graphiti_password: str | None = None
    graphiti_semaphore_limit: int = 4
    graphiti_telemetry_enabled: bool = False
    # ``auto`` is retained for compatibility selection, but it never chooses
    # MiniMax; production pins its bounded OpenRouter route explicitly.
    graphiti_llm_provider: str = "auto"
    graphiti_llm_api_key: str | None = None
    graphiti_llm_base_url: str | None = None
    graphiti_llm_model: str = "auto"
    graphiti_llm_small_model: str = "auto"
    graphiti_llm_max_input_tokens: int = 30_000
    graphiti_embedding_provider: str = "openrouter"
    graphiti_embedding_api_key: str | None = None
    graphiti_embedding_base_url: str | None = None
    graphiti_embedding_model: str | None = None
    graphiti_embedding_dim: int | None = None
    graphiti_embedding_auth_scheme: str | None = None
    graphiti_rerank_model: str | None = None
    graphiti_write_item_timeout_seconds: float = 180.0
    graphiti_write_close_timeout_seconds: float = 10.0
    kuzu_db: Path = Path("./data/graphiti.kuzu")
    causal_memory_auto_approve_enabled: bool = False
    causal_memory_auto_approve_interval_seconds: float = 300.0
    causal_memory_auto_approve_limit: int = 25
    # Grounded verification before inferred promotion. Fail-closed: judge
    # unavailability, error, or budget exhaustion leaves proposals pending.
    causal_memory_judge_enabled: bool = True

    langfuse_enabled: bool = False
    langfuse_host: str = Field(
        default="",
        validation_alias=AliasChoices("LANGFUSE_HOST", "LANGFUSE_BASE_URL"),
    )
    langfuse_public_key: str | None = None
    langfuse_secret_key: str | None = None
    langfuse_sample_rate: float = 1.0
    langfuse_redaction_enabled: bool = True

    llm_default_provider: str = "disabled"
    # The cheap fact pass may touch every five-minute bucket. Request count is
    # therefore a loop-safety guard, while input and USD remain the spend
    # guards. 500 calls at the limits below still cannot recreate the 25.8M
    # input-token day observed before attention-first admission.
    llm_daily_request_limit: int = 500
    llm_daily_usd_limit: float = 1.0
    # Paid-call admission is enforced centrally by LLMGateway before provider
    # transport. The request and input-token ceilings are independent: a small
    # number of oversized prompts must not consume an unbounded daily context.
    llm_daily_input_token_limit: int = 2_500_000
    llm_fact_extraction_daily_request_limit: int = 400
    llm_background_daily_request_limit: int = 48
    llm_narrative_reduce_daily_request_limit: int = 24
    llm_alpha_membership_daily_request_limit: int = 6
    llm_semantic_embedding_daily_request_limit: int = 24
    llm_social_editorial_daily_request_limit: int = 0
    llm_exact_cognition_daily_request_limit: int = 24
    # Independent WALPHA Contribution Agent allowance. It still consumes the
    # shared global request/token/USD budget, but cannot borrow another task's
    # unused allowance or exceed this narrower scope.
    llm_walpha_contribution_daily_request_limit: int = 100
    llm_walpha_contribution_daily_input_token_limit: int = 800_000
    llm_walpha_contribution_daily_usd_limit: float = 0.50

    polling_data_dir: Path = Path("./data/polling")
    analysis_worker_interval_seconds: int = 300
    # Cognitive reliability v2. All mutating/LLM paths remain opt-in until the
    # Postgres shadow canary passes; projection itself is safe to run in shadow.
    brain_window_mode: str = "legacy_rolling"
    brain_v2_projection_enabled: bool = False
    brain_v2_analysis_enabled: bool = False
    brain_cognitive_material_stage_enabled: bool = False
    brain_v2_memory_writeback_enabled: bool = False
    brain_v2_shadow_mode: bool = True
    brain_v2_bootstrap_mode: str = "tail"
    brain_v2_bootstrap_start_at: str | None = None
    brain_v2_stream_key: str = "twitter_input_v2"
    brain_queue_stream_key: str = "twitter_fresh_queue_v1"
    # One five-minute wake snapshots the complete realistic fresh-feed burst.
    # The immutable cohort is then split into bounded chunks; this is a safety
    # ceiling, not a target batch size.
    brain_queue_batch_limit: int = 1_000
    brain_queue_projection_batch_limit: int = 5_000
    brain_v2_bootstrap_lookback_seconds: int = 7200
    # Historical evidence stays durable but must not consume the live semantic
    # budget unless an operator explicitly opens a bounded replay lane.
    brain_historical_llm_recovery_enabled: bool = False
    brain_bucket_seconds: int = 300
    brain_bucket_close_delay_seconds: int = 120
    brain_late_correction_grace_seconds: int = 1800
    brain_late_correction_min_independent_count: int = 2
    brain_v2_window_lease_seconds: int = 900
    brain_v2_close_batch_limit: int = 200
    # The all-post Flash pass carries a system prompt and strict response schema
    # inside the same 6k gateway budget. Keep the fresh evidence slice small;
    # oversized bursts are split into more durable chunks, never truncated.
    brain_chunk_target_tokens: int = 1_200
    brain_chunk_hard_tokens: int = 1_800
    # Short social posts can fit hundreds of rows under a token-only limit,
    # while the structured WindowFinding output still grows with every event.
    # Keep extraction JSON narrow and let the bounded global reduce reconnect
    # entities across the lossless child chunks.
    brain_chunk_max_tweets: int = 8
    brain_max_chunks_per_bucket: int = 64
    # Six concurrent, bounded M2.7 fact chunks keep the measured 10x profile
    # inside the 210-second report P95 gate. Narrative reduction remains in its
    # separate durable two-worker pool.
    brain_chunk_concurrency: int = 6
    brain_synthesis_max_children: int = 12
    brain_chunk_max_attempts: int = 3
    # Media-bearing tweets cross a per-post durable admission barrier before
    # their first semantic pass. This wait is only a post-claim race guard;
    # ordinary ready posts continue and unresolved chunks are deferred.
    brain_media_readiness_enabled: bool = False
    # The live lane is text/fact first. Unresolved media remains durable and is
    # incorporated by the correction lane instead of holding fresh windows.
    # Historical replay may still use the strict media admission barrier.
    brain_live_media_admission_enabled: bool = False
    brain_media_wait_seconds: float = 25.0
    brain_media_correction_enabled: bool = False
    brain_media_correction_limit: int = 2
    # A second bounded reasoning pass may connect entities split across child
    # chunks; deterministic parent join remains the fail-closed fallback.
    brain_global_reduce_max_input_chars: int = 120_000
    brain_global_reduce_max_tokens: int = 8_000
    # Conveyor v4 splits the old all-in-one WindowFinding call into:
    # 1) narrow machine fact extraction, 2) memory-aware narrative reduce,
    # 3) human report/Telegram rendering.  Defaults stay disabled until the
    # extraction-vs-window regression gate passes on real cohorts.
    brain_conveyor_v4_enabled: bool = False
    # Five-minute source facts are already normalized in Postgres. When
    # enabled, project those facts locally and reserve LLM budget for the
    # memory-aware NarrativeReduce attention/linkage pass.
    brain_deterministic_fact_extraction_enabled: bool = False
    autonomy_runtime_enabled: bool = False
    autonomy_runtime_interval_seconds: int = 60
    evidence_acquisition_enabled: bool = False
    evidence_acquisition_batch_limit: int = 8
    evidence_acquisition_lease_seconds: int = 180
    evidence_acquisition_replay_days: int = 30
    insight_revision_enabled: bool = False
    insight_revision_batch_limit: int = 8
    insight_auto_promotion_enabled: bool = False
    # Subscription/request caps are telemetry by default. Correctness and SLO
    # may be throttled only when the operator explicitly enables enforcement.
    agent_usage_caps_enforced: bool = False
    brain_fact_extract_route_key: str = "openrouter:qwen/qwen3.7-flash"
    # Live chronological text work has a separate route from broad operator
    # reasoning and vision. This deliberately bypasses legacy production
    # overrides that may still pin the old fact/reducer keys to M3.
    brain_live_text_route_key: str = "openrouter:qwen/qwen3.7-flash"
    brain_live_fact_max_tokens: int = 4_096
    brain_live_reduce_max_tokens: int = 4_500
    brain_narrative_reduce_route_key: str = "openrouter:qwen/qwen3.7-plus"
    brain_narrative_reduce_fallback_route_key: str = "openrouter:qwen/qwen3.7-plus"
    # Reasoning models spend part of the completion budget before serializing
    # the strict reducer JSON. Keep this separate from the legacy parent reduce.
    # One chronological reducer job owns one wall-clock budget across primary
    # generation and the optional single repair. Provider/model context limits
    # do not replace this queue-safety deadline.
    brain_narrative_reduce_deadline_seconds: float = 210.0
    # The primary route may not consume the whole job deadline. This leaves a
    # bounded validation/repair window; a distinct quality fallback also owns
    # its reserve instead of starting with milliseconds left.
    brain_narrative_reduce_primary_deadline_seconds: float = 90.0
    brain_narrative_reduce_fallback_reserve_seconds: float = 90.0
    # A terminal/missing reducer must not hold every later memory transition
    # forever. Active queued/running/retry work is never skipped.
    brain_transition_gap_seconds: float = 1_800.0
    brain_chat_agentic_enabled: bool = False
    brain_chat_agentic_route_key: str = "openrouter:qwen/qwen3.7-plus"
    brain_chat_agentic_max_tool_calls: int = 6
    # Durable cross-domain Alpha Stories. The deterministic projector can be
    # calibrated in shadow without provider calls; synthesis/publication stay
    # independently fail-closed until their quality gates are accepted.
    alpha_story_enabled: bool = False
    alpha_story_shadow_mode: bool = True
    alpha_story_projector_interval_seconds: float = 30.0
    alpha_story_projector_batch_limit: int = 20
    alpha_story_projector_lease_seconds: int = 300
    alpha_story_materiality_threshold: float = 25.0
    alpha_story_synthesis_enabled: bool = False
    alpha_story_synthesis_route_key: str = "openrouter:qwen/qwen3.7-plus"
    alpha_story_synthesis_fallback_route_key: str = "openrouter:qwen/qwen3.7-plus"
    alpha_story_synthesis_max_tokens: int = 2_500
    alpha_story_synthesis_batch_limit: int = 4
    alpha_story_synthesis_max_attempts: int = 1
    alpha_story_synthesis_hourly_primary_call_cap: int = 12
    alpha_story_synthesis_lease_seconds: int = 300
    alpha_story_prompt_version: str = "alpha_story_editorial_v1"
    # Cognitive thread-membership interpretation remains independently gated.
    # It writes a shadow result beside deterministic causal proposals and has
    # neither thread-admission nor channel-publication authority.
    alpha_membership_synthesis_enabled: bool = False
    alpha_membership_synthesis_route_key: str = "openrouter:qwen/qwen3.7-plus"
    alpha_membership_synthesis_max_tokens: int = 1_400
    alpha_membership_synthesis_batch_limit: int = 4
    alpha_membership_synthesis_hourly_call_cap: int = 12
    alpha_membership_synthesis_lease_seconds: int = 300
    # A quality-passed cognitive result may mutate private thread memory only
    # when the deterministic relation also passes the bounded autonomy gate.
    # This never grants website, Telegram, or X publication authority.
    alpha_membership_auto_admission_enabled: bool = False
    alpha_membership_auto_admission_batch_limit: int = 4
    alpha_story_publication_enabled: bool = False
    # New CognitiveEpisodeV1 channel workers are independently gated from the
    # legacy social-editorial scheduler and remain held/dry-run even when on.
    # Deep assessment is independently injected into the same resident worker.
    # It remains false until release identity, replay and model-policy gates pass.
    cognitive_assessment_shadow_enabled: bool = False
    # New assessment calls use only this exact accepted DeepSeek/OpenRouter
    # route. Historical MiniMax and generic OpenRouter values remain loadable
    # in durable contracts, but the live bootstrap rejects them. The worker also
    # requires this value to equal the readiness receipt's model_route before it
    # runs.
    cognitive_assessment_model_route: str = "openrouter:deepseek/deepseek-v4.1-flash"
    # Exact upstream pin inside OpenRouter for that route: comma-separated
    # provider slugs sent with allow_fallbacks=false. Each upstream keeps its
    # own prompt cache and serves its own precision; an empty value removes the
    # pin. A malformed value fails the worker bootstrap closed.
    cognitive_assessment_provider_order: str = "deepseek"
    # Sanitized, content-addressed release-coordinator receipt. It contains no
    # prompt, provider response or secret and is consumed only by this worker.
    cognitive_assessment_dark_readiness_json: str = ""
    # Provider-free continuation from admitted material intents into immutable
    # attention snapshots. It never authorizes assessment or publication.
    cognitive_attention_shadow_enabled: bool = False
    cognitive_attention_shadow_max_age_hours: int = 24
    # Runtime Control Plane-owned remeasurement pacing.  The cognitive worker
    # consumes these through cognitive_shadow_runtime_policy; no Compose/ENV
    # route is registered for either value.
    cognitive_remeasurement_cooldown_seconds: int = 300
    cognitive_remeasurement_max_attempts_per_hour: int = 12
    cognitive_assessment_admission_enabled: bool = False
    # Deterministic web-review eligibility. These gates never queue Telegram
    # or X and never bypass the explicit publication transition.
    alpha_story_review_min_confidence: float = 0.55
    alpha_story_review_min_score: float = 25.0
    alpha_story_review_min_independent_sources: int = 2
    alpha_story_confirmed_min_confidence: float = 0.65

    # Independent Social Output editorial layer. The selector reads only
    # materialized Source Alpha, Hot Motion/Social Radar and stored token
    # evidence; Alpha Story is optional and never gates draft creation.
    social_editorial_enabled: bool = False
    social_editorial_llm_enabled: bool = False
    social_editorial_route_key: str = "openrouter:qwen/qwen3.7-plus"
    # Retained prompt identity for usage-ledger and RCP compatibility. Despite
    # the historical "cognitive" name, this route is only an optional copy
    # editor; accepted cognitive observations have a separate assessment owner.
    social_editorial_prompt_version: str = "social-editorial-en-v5-channel-voice"
    social_editorial_max_tokens: int = 1_600
    social_editorial_max_input_chars: int = 12_000
    social_editorial_interval_seconds: float = 300.0
    social_editorial_batch_limit: int = 4
    social_editorial_max_attempts: int = 2
    social_editorial_lease_seconds: int = 300
    social_editorial_hourly_call_cap: int = 12
    social_editorial_caller_window_hours: int = 12
    social_editorial_momentum_window_hours: int = 6
    social_editorial_minimum_callers: int = 3
    social_editorial_minimum_peak_multiple: float = 2.0
    social_editorial_minimum_independent_actors: int = 3
    social_editorial_max_x_posts: int = 3

    media_local_dir: Path = Path("./data/media")
    openrouter_api_key: str | None = None
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    # OpenRouter text routes remain fail-closed unless explicitly enabled.
    # Production selects the Qwen profile in compose. MiniMax is retired from
    # live selection and cannot be used as a fallback.
    openrouter_text_enabled: bool = False
    openrouter_vision_enabled: bool = False
    openrouter_vision_model: str = ""
    openrouter_vision_fallback: str = ""
    openrouter_vision_max_image_bytes: int = 2_000_000
    openrouter_vision_timeout_seconds: float = 30.0
    openrouter_vision_budget_usd: float = 0.50
    openrouter_vision_limit: int = 30
    # Paid vision is fail-closed behind normalized token/episode lineage in
    # production. Explicit bounded media/tweet ids remain the operator override.
    twitter_media_vision_admission_enabled: bool = False
    openrouter_embedding_model: str = "google/gemini-embedding-2"
    openrouter_embedding_dimensions: int = 768
    openrouter_embedding_document_input_type: str = "search_document"
    openrouter_embedding_query_input_type: str = "search_query"
    openrouter_embedding_similarity_input_type: str = "semantic_similarity"
    openrouter_embedding_timeout_seconds: float = 30.0
    openrouter_embedding_auth_scheme: str = "Bearer"
    # Concurrency for embedding calls. Lowered from 5 → 1 after observed
    # Gemini embedding route rate-limit spikes. Some routes allocate modest RPM
    # per base model; bursting supervisor, media, and Graphiti workers can blow
    # past that quickly.
    # Operator can override via OPENROUTER_EMBEDDING_CONCURRENCY env when
    # they migrate to a higher-RPM model.
    openrouter_embedding_concurrency: int = 1
    twitter_media_download_concurrency: int = 5
    semantic_embedding_enabled: bool = False
    semantic_context_limit: int = 5
    # When the assembled window context exceeds the role budget, trim the warm
    # (retrieved-memory) tier down to fit instead of hard-refusing the window.
    # Set False to restore the legacy refuse-on-hard-limit behaviour.
    context_budget_adaptive_trim: bool = True
    # Comma-separated list of source_table values fed into
    # `load_semantic_memory_context`. Empty / unset → media only
    # (legacy behaviour). Recommended in production:
    # "tweet_media_analysis,memory_episode,handle_dossier,llm_finding".
    semantic_context_source_tables: str = "tweet_media_analysis"
    gemini_api_key: str | None = None
    gemini_file_search_store_name: str | None = None

    telegram_bot_token: str | None = None
    telegram_chat_id: str | None = None
    telegram_chat_id_alerts: str | None = None
    telegram_chat_id_dev_feed: str | None = None
    telegram_chat_id_work: str | None = None
    telegram_chat_id_public: str | None = None
    telegram_alert_enabled: bool = False
    telegram_alert_min_severity: str = "high"
    telegram_alert_dry_run: bool = True
    telegram_alert_parse_mode: str = ""
    telegram_alert_timeout_seconds: float = 20.0
    # Telegram presentation is channel-selectable while canonical facts stay
    # English. Per-channel values override the global default.
    telegram_alert_language: str = "en"
    telegram_alert_language_alerts: str = ""
    telegram_alert_language_work: str = ""
    telegram_alert_language_public: str = "en"
    telegram_alert_translate_source: bool = False
    telegram_alert_max_age_minutes: int = 120
    # Fail-closed public publication lane. This never reads operator_alert_event.
    walpha_public_telegram_enabled: bool = False
    walpha_public_telegram_dry_run: bool = True
    walpha_public_telegram_interval_seconds: float = 30.0
    walpha_public_telegram_daily_cap: int = 10
    walpha_public_base_url: str = ""
    # Private Telegram transport for the existing read-only Brain Chat.
    # Secrets remain in .env / Dokploy; allowlists are fail-closed when empty.
    telegram_brain_chat_enabled: bool = False
    telegram_brain_chat_reuse_alert_bot: bool = False
    telegram_brain_chat_bot_token: str | None = None
    telegram_brain_chat_bot_key: str = "brain-chat"
    telegram_brain_chat_webhook_url: str = "https://app.narrata.xyz/webhooks/telegram/brain-chat"
    telegram_brain_chat_webhook_secret: str | None = None
    telegram_brain_chat_owner_secret: str | None = None
    telegram_brain_chat_allowed_user_ids: str = ""
    telegram_brain_chat_allowed_chat_ids: str = ""
    telegram_brain_chat_include_graph_memory: bool = False
    telegram_brain_chat_worker_interval_seconds: float = 1.0
    telegram_brain_chat_worker_concurrency: int = 1
    telegram_brain_chat_lease_seconds: int = 600
    telegram_brain_chat_max_attempts: int = 3
    telegram_brain_chat_max_queued_per_chat: int = 3
    telegram_brain_chat_rate_limit_per_minute: int = 10
    telegram_brain_chat_global_rate_limit_per_minute: int = 30
    telegram_brain_chat_transport_retention_days: int = 30
    telegram_brain_chat_timeout_seconds: float = 20.0
    # Separate public-channel source collector. This is never the alert or
    # Brain Chat bot and is fail-closed to shadow mode in the first slice.
    telegram_source_enabled: bool = False
    telegram_source_shadow_mode: bool = True
    telegram_source_live_canary_enabled: bool = False
    telegram_source_live_canary_max_channels: int = 10
    telegram_source_collector_key: str = "telegram-public-shadow-v1"
    telegram_source_api_id: int | None = None
    telegram_source_api_hash: str | None = None
    telegram_source_phone: str | None = None
    telegram_source_session_path: str = ""
    # Credential-free fallback over public t.me/s pages. It is a bounded
    # shadow canary, not a replacement for MTProto edits/deletes/live updates.
    telegram_source_web_preview_enabled: bool = False
    telegram_source_web_preview_freshness_hours: int = 24
    telegram_source_web_preview_timeout_seconds: float = 12.0
    telegram_source_web_preview_max_posts: int = 20
    telegram_source_web_preview_poll_interval_seconds: int = 600
    telegram_source_web_preview_worker_tick_seconds: int = 60
    social_evidence_allowed_lateness_seconds: int = 120
    twitterapi_webhook_normalizer_max_attempts: int = 5
    twitterapi_webhook_normalizer_lease_seconds: int = 300
    twitterapi_webhook_normalizer_drain_max: int = 5
    twitterapi_webhook_normalizer_interval_seconds: int = 60
    # Comma-separated canonical actor keys (for example ``x:wherealpha``)
    # owned by WALPHA. Their inbound webhook echoes are retained for delivery
    # audit but excluded from evidence, confirmations and reputation.
    walpha_owned_actor_keys: str = ""
    # The production runtime continuously materializes the idempotent WALPHA
    # shadow projection. Runtime market geometry crosses only the protected
    # pf-volume-check HTTPS boundary; no sibling database fallback is allowed.
    walpha_runtime_interval_seconds: float = 600.0
    # Even with unchanged source watermarks, periodically rebuild the bounded
    # window to protect against a missed upstream watermark.
    walpha_projection_force_refresh_seconds: float = 21_600.0
    # Live market enrichment is an optional producer/provider lane. Keep it
    # disabled while the PF/on-chain host is serving as the isolated build
    # runner so public snapshot publication cannot be delayed by provider
    # subprocess timeouts on the traffic VPS.
    walpha_market_refresh_enabled: bool = False
    # Dormant WALPHA reward foundation. The runtime policy keeps observation
    # behind shadow and structurally denies claim/settlement until their
    # separately reviewed durable and signer boundaries exist.
    # Temporary source-worker bootstrap fallback; an active RCP revision wins.
    walpha_reward_source_runtime_enabled: bool = False
    walpha_reward_shadow_enabled: bool = False
    walpha_creator_fee_observer_enabled: bool = False
    walpha_creator_fee_claim_enabled: bool = False
    walpha_reward_settlement_enabled: bool = False
    # Dedicated multimodal cognition for the bounded Contribution Agent. It
    # reuses OPENROUTER_API_KEY through LLMGateway but has a pinned route,
    # prompt identity and budget. No runtime caller exists in the foundation.
    walpha_contribution_model_enabled: bool = False
    walpha_contribution_concurrency: int = Field(default=1, ge=1, le=8)
    # Authenticated manual operator workbench. This may call only the pinned
    # contribution route and never enables the resident contribution worker.
    walpha_contribution_workbench_enabled: bool = False
    # The selected experimental DeepSeek endpoint is not available under
    # OpenRouter's data_collection=deny filter. Keep provider data collection
    # as a separate explicit consent gate even for the manual Workbench.
    walpha_contribution_provider_data_collection_allowed: bool = False
    walpha_contribution_model_route_key: str = "openrouter:deepseek/deepseek-v4-flash-vision-exp"
    walpha_contribution_model_prompt_version: str = "walpha-contribution-analysis-v1"
    walpha_contribution_model_reasoning_effort: Literal["none", "low", "high", "max"] = "none"
    walpha_contribution_model_max_input_tokens: int = 12_000
    walpha_contribution_model_max_output_tokens: int = 512
    walpha_contribution_model_max_images: int = 4
    walpha_contribution_model_max_attempts: int = 1
    walpha_contribution_model_deadline_seconds: float = 20.0
    walpha_market_refresh_interval_seconds: float = 300.0
    walpha_project_lookback_days: int = 2
    walpha_project_limit: int = 5_000
    walpha_market_refresh_limit: int = 25
    # Disable the PF-first request without changing the fallback hierarchy.
    # Production may run strict GMGN -> Codex until PF coverage is subscribed.
    walpha_pf_volume_market_enabled: bool = False
    # Exact-asset WALPHA confirmations, measured milestones and invalidations
    # may enter the existing Telegram operator lane. First-actionable events
    # remain shadow because the dedicated first-touch alert already owns that
    # moment; X publication and trade authority remain disabled.
    walpha_telegram_alerts_enabled: bool = False
    # Temporary agent-owned hot market cache. The worker reads immutable R2
    # manifests and closed 3-second cells; it never writes pf-volume storage.
    walpha_r2_market_cache_enabled: bool = False
    # Keep independent from cache reads so the expensive R2 materializer can
    # be stopped after Tiger parity without deleting already cached fallback.
    walpha_r2_market_worker_enabled: bool = True
    walpha_r2_endpoint: str = ""
    walpha_r2_bucket: str = ""
    walpha_r2_access_key_id: str | None = None
    walpha_r2_secret_access_key: str | None = None
    walpha_r2_region: str = "auto"
    walpha_r2_force_path_style: bool = False
    walpha_r2_prefix: str = "pf/ml-datasets"
    walpha_r2_lookback_hours: int = 48
    walpha_r2_scan_overlap_hours: int = 2
    walpha_r2_baseline_buffer_minutes: int = 60
    walpha_r2_worker_interval_seconds: float = 300.0
    walpha_r2_max_active_mints: int = 40
    walpha_r2_max_list_pages_per_cycle: int = 12
    walpha_r2_max_manifests_per_cycle: int = 12
    walpha_r2_max_object_bytes: int = 8_388_608
    walpha_r2_max_cycle_bytes: int = 67_108_864
    walpha_r2_retention_hours: int = 72
    twitter_profile_refresh_enabled: bool = True
    twitter_profile_refresh_interval_seconds: int = 600
    twitter_profile_refresh_stale_hours: int = 72
    twitter_profile_refresh_limit: int = 5
    twitter_profile_refresh_daily_usd_limit: float = 0.10

    dev_launch_inactive_seconds: int = 60
    dev_launch_worker_interval_seconds: float = 10.0
    dev_launch_telegram_enabled: bool = False
    dev_launch_telegram_initial_enabled: bool = False
    dev_launch_telegram_final_enabled: bool = True
    dev_launch_telegram_min_trades: int = 20
    dev_launch_telegram_min_unique_wallets: int = 10
    dev_launch_telegram_min_volume_sol: float = 10.0
    dev_launch_telegram_min_peak_market_cap_sol: float = 100.0
    dev_launch_telegram_top_wallet_min_pnl_sol: float = 2.0
    dev_launch_wallet_pnl_enabled: bool = True
    dev_launch_top_trader_limit: int = 20
    dev_launch_wallet_pnl_min_stage_index: int = 2

    opencode_go_base_url: str = "https://opencode.ai/zen/go/v1"
    opencode_go_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("OPENCODE_API_KEY", "OPENCODE_GO_KEY", "OPENKODE_GO_KEY"),
    )
    opencode_go_smoke_model: str = "deepseek-v4-flash"
    opencode_cli_smoke_model: str = "opencode-go-plan/deepseek-v4-pro"
    # These defaults must match the cheap routes Compose already deploys. Every
    # one of them used to default to a DeepSeek reasoning model, the most
    # expensive family the gateway can reach, so a worker started without the
    # Compose environment (a new service, a local run) would have silently routed
    # its whole lane onto it. The pinned Compose values are unchanged; only the
    # fallback behind a missing variable becomes the affordable one.
    llm_default_model: str = "qwen/qwen3.7-flash"
    llm_fallback_model: str = "qwen/qwen3.7-plus"
    llm_task_window_analysis_model: str = "qwen/qwen3.7-flash"
    llm_task_report_render_model: str = "qwen/qwen3.7-plus"
    llm_task_long_context_model: str = "kimi-for-coding"
    llm_task_cheap_extract_model: str = "qwen/qwen3.7-flash"
    llm_task_translation_model: str = "qwen/qwen3.7-flash"
    llm_task_gap_scan_model: str = "grok-4.3"
    llm_task_scanner_pattern_model: str = "qwen/qwen3.7-flash"
    llm_max_input_tokens: int = 15_000
    llm_max_output_tokens: int = 2_000
    # Structured heavy-reasoning routes need more headroom than the 2k baseline
    # so JSON is not truncated mid-object (parse_failed).
    llm_reasoning_max_output_tokens: int = 20_000
    llm_request_timeout_seconds: float = 120.0
    llm_rolling_context_windows: int = 3
    llm_worker_budget_fraction_per_5h: float = 0.25
    llm_disabled_routes: str = ""
    llm_require_credentials_for_background_routes: bool = True

    openai_api_key: str | None = None
    # Retained solely so historical configuration/attempt readers can hydrate
    # old data. No new runtime path may use these MiniMax settings.
    minimax_api_key: str | None = None
    minimax_base_url: str = "https://api.minimax.io/v1"
    minimax_default_model: str = "MiniMax-M3"
    # Retired compatibility flag. It is ignored by live vision selection.
    minimax_vision_enabled: bool = False
    twitter_media_live_only: bool = True
    twitter_media_live_max_age_hours: int = 2
    zai_api_key: str | None = Field(default=None, validation_alias="ZAI_API_KEY")
    zai_coding_base_url: str = "https://api.z.ai/api/coding/paas/v4"
    zai_default_model: str = "glm-5.1"
    zai_smoke_models: str = "glm-5.1,glm-4.5"
    zai_opencode_provider_id: str = "zai-coding-plan"
    kimi_api_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("KIMI_API_KEY", "kimi_api_key"),
    )
    kimi_base_url: str = "https://api.kimi.com/coding/v1"
    kimi_default_model: str = "kimi-for-coding"
    kimi_coding_user_agent: str = "claude-code/0.1.0"
    kimi_code_api_key: str | None = Field(default=None, validation_alias="KIMI_CODE_API_KEY")
    kimi_code_base_url: str = "https://api.kimi.com/coding/v1"
    kimi_code_default_model: str = "kimi-for-coding"

    # EigenAI — OpenAI-compatible gateway. Used as the volume / sync text
    # lane (qwen3-next handles entities plus lightweight meaning).
    eigenai_api_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("EIGENAI_API_KEY", "eigenai_api_key"),
    )
    eigenai_base_url: str = "https://api-web.eigenai.com/api/v1"
    eigenai_volume_model: str = "qwen3-next-80b-a3b-thinking"
    # Heavy reasoning lane model on EigenAI. As of 2026-05-17 PM we
    # rerouted heavy_reasoning OFF fal.ai Nemotron (operator's fal quota
    # got burned by pf-x-research-agent screenshots) ONTO EigenAI
    # qwen3-next-80b-a3b-thinking. Empirically it caught the same
    # nuance (same_as_hypothesis flipski77↔Cented7) at 5.2s and
    # $0.0012/call vs Nemotron's 8.5s/$0.0015. Requires
    # chat_template_kwargs={"enable_thinking": False} via extra_body.

    # fal.ai — async queue. Used as the heavy reasoning lane (Nemotron 3
    # Nano Omni `no_think` mode) and the image multimedia lane (Nemotron
    # /vision endpoint). Decision rationale and empirical findings live in
    # docs/concepts/nemotron-eigenai-switch-2026-05-17.md (REVISION block).
    fal_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("FAL_KEY", "fal_key"),
    )
    fal_base_url: str = "https://queue.fal.run"
    fal_nemotron_text_path: str = "nvidia/nemotron-3-nano-omni"
    fal_nemotron_vision_path: str = "nvidia/nemotron-3-nano-omni/vision"
    fal_request_timeout_seconds: float = 180.0
    fal_poll_interval_seconds: float = 2.0

    local_llm_base_url: str | None = None
    local_llm_api_key: str | None = None
    local_llm_default_model: str = "local-model"

    apify_api_token: str | None = None
    apify_actor_id: str = "apidojo/twitter-scraper-lite"
    apify_run_timeout_seconds: int = 120
    apify_profile_usd_estimate: float = 0.001

    xai_api_key: str | None = None
    xai_base_url: str = "https://api.x.ai/v1"
    xai_default_model: str = "grok-4.3"
    xai_input_usd_per_1k: float = 0.00125
    xai_output_usd_per_1k: float = 0.0025
    xai_request_timeout_seconds: float = 180.0
    # Contract-bound project/social research is isolated from every canonical
    # on-chain lane. It is fail-closed until both the switch and API key are
    # present; first-touch Telegram delivery never waits for this worker.
    project_intelligence_enabled: bool = False
    project_intelligence_telegram_enabled: bool = False
    project_intelligence_refresh_hours: int = 6
    project_intelligence_worker_interval_seconds: float = 30.0
    project_intelligence_lease_seconds: int = 600
    project_intelligence_max_attempts: int = 3
    project_intelligence_daily_request_limit: int = 200
    project_intelligence_hourly_request_limit: int = Field(default=0, ge=0, le=100, strict=True)
    project_intelligence_daily_usd_limit: float = 5.0
    project_intelligence_alert_materiality: float = 0.35
    project_intelligence_min_object_age_hours: int = 24
    project_intelligence_min_project_anchors: int = 2
    project_intelligence_min_distinct_actors: int = 2
    xai_project_intelligence_model: str = "grok-4.3"
    xai_project_reasoning_effort: Literal["none", "low", "medium", "high"] = "low"
    xai_project_web_search_enabled: bool = False
    xai_project_baseline_max_turns: int = 2
    xai_project_delta_max_turns: int = 2
    xai_project_max_output_tokens: int = 5_000
    # Current xAI server-side Web Search and X Search price per invocation.
    # Successful responses prefer provider-billed cost_in_usd_ticks; this
    # setting remains the fallback for older/mocked responses.
    xai_project_tool_call_usd: float = 0.005

    @property
    def owned_actor_keys(self) -> list[str]:
        return split_csv(self.walpha_owned_actor_keys)


def split_csv(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
