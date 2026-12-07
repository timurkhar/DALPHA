import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";

/**
 * Participant read-API contract v1 (`/api/public/v1/participant/*`), shared by
 * server and client code. The Python read API owns the semantics; this module
 * only parses its answers defensively, so a drifting payload becomes an
 * "unavailable" state instead of a crash.
 */

export type ParticipantAdmissionMode = "off" | "allowlist" | "open";

export type ParticipantAdmission = {
  mode: ParticipantAdmissionMode;
  admitted: boolean | null;
};

export type ParticipantIdentity = {
  xUserId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
};

export type ParticipantPayoutAddress = {
  address: string;
  source: string;
  designatedAt: string;
  /** When the address came into force; a first address is in force at once. */
  effectiveAt: string | null;
};

/** A changed address waiting for its cooling; rewards keep going to the address in force meanwhile. */
export type ParticipantPendingPayoutAddress = ParticipantPayoutAddress & { effectiveAt: string | null };

/** A changed address under review; the participant never sees why. */
export type ParticipantPayoutAddressHold = {
  address: string;
  since: string | null;
};

export type PostClaimStatus = "received" | "accepted" | "rejected";

/** One web post-claim submission, in the shape `POST /participant/post-claims` and `GET /participant/me` both use. */
export type PostClaim = {
  requestId: string;
  tweetId: string;
  url: string;
  status: PostClaimStatus;
  reasonCode: string | null;
  duplicate: boolean;
  createdAt: string;
};

export type ParticipantView = {
  identity: ParticipantIdentity;
  admission: ParticipantAdmission;
  summary: { reserveLamports: number; paidLamports: number; countedPosts: number };
  payoutAddress: ParticipantPayoutAddress | null;
  pendingPayoutAddress: ParticipantPendingPayoutAddress | null;
  payoutAddressHold: ParticipantPayoutAddressHold | null;
  canSubmitAddress: boolean;
  canSubmitPost: boolean;
  /** The participant's 20 most recent web claims, newest first. */
  postClaims: PostClaim[];
  /** Same object as `GET /api/public/v1/rewards`, filtered to this participant. */
  rewards: JsonObject;
};

/** Every failure code `POST /participant/payout-address` may answer with. */
export const PAYOUT_ADDRESS_ERROR_CODES = [
  "invalid_solana_address",
  "participant_session_invalid",
  "x_reauth_required",
  "participant_access_closed",
  "participant_not_admitted",
  "participant_identity_mismatch",
  "no_active_reward_program",
  "address_not_a_wallet",
  "payout_address_change_limit",
  "x_verification_unavailable",
  "address_check_unavailable",
  "participant_not_eligible",
  "payout_address_not_eligible",
] as const;

export type PayoutAddressErrorCode = (typeof PAYOUT_ADDRESS_ERROR_CODES)[number];

/**
 * Codes that mean the form's own request is broken (a malformed or reused
 * request id, or a body the gateway refuses as too large). Reloading the page
 * starts a fresh request.
 */
const PAYOUT_ADDRESS_RELOAD_CODES: readonly string[] = [
  "invalid_request_id",
  "payout_address_request_conflict",
  "participant_request_too_large",
];

/**
 * A failed save as the payout-address block shows it. `save_reload_required`
 * asks for a reload; `save_unavailable` asks to try again later and also
 * covers `participant_access_unavailable`, `participant_upstream_unavailable`,
 * `invalid_x_user_id` and any code this build does not know.
 */
export type PayoutAddressFailureStatus = PayoutAddressErrorCode | "save_reload_required" | "save_unavailable";

/**
 * How a save ended. `saved`: the first address is in force now. `scheduled`: a
 * change takes effect at `effectiveAt`; rewards until then go to the address in
 * force. `held`: a change is under review. `unchanged`: it already was the
 * address in force (a pending change to another address is withdrawn).
 */
export type PayoutAddressSaveStatus = "saved" | "scheduled" | "held" | "unchanged";

/** Result of the `/me` save action, as the payout-address block consumes it. */
export type PayoutAddressSaveResult =
  | {
      status: PayoutAddressSaveStatus;
      payoutAddress: ParticipantPayoutAddress | null;
      pendingPayoutAddress: ParticipantPendingPayoutAddress | null;
      effectiveAt: string | null;
    }
  | { status: PayoutAddressFailureStatus };

export function isPayoutAddressSaveStatus(value: unknown): value is PayoutAddressSaveStatus {
  return value === "saved" || value === "scheduled" || value === "held" || value === "unchanged";
}

/**
 * Codes the Better Auth admission hook puts in `?error=` when it refuses a new
 * participant. `access_denied` comes from X when the participant cancels.
 */
export const SIGN_IN_REFUSAL_CODES = [
  "participant_access_closed",
  "participant_not_admitted",
  "participant_admission_unavailable",
] as const;

export type SignInRefusalCode = (typeof SIGN_IN_REFUSAL_CODES)[number];

/** Header state served by `/api/participant/header`. */
export type ParticipantHeaderState = {
  mode: ParticipantAdmissionMode;
  participant: { handle: string | null; avatarUrl: string | null } | null;
};

/** Solana public keys are 32-44 base58 characters; the read API does the full check. */
export const SOLANA_ADDRESS_SHAPE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function parseAdmissionMode(value: unknown): ParticipantAdmissionMode | null {
  return value === "off" || value === "allowlist" || value === "open" ? value : null;
}

export function parseAdmission(value: unknown): ParticipantAdmission | null {
  const record = objectValue(value);
  const mode = parseAdmissionMode(record.mode);
  if (!mode) return null;
  const admitted = typeof record.admitted === "boolean" ? record.admitted : null;
  return { mode, admitted };
}

export function parsePayoutAddress(value: unknown): ParticipantPayoutAddress | null {
  const record = objectValue(value);
  const address = textValue(record.address).trim();
  if (!address) return null;
  return {
    address,
    designatedAt: textValue(record.designatedAt),
    effectiveAt: textValue(record.effectiveAt) || null,
    source: textValue(record.source),
  };
}

export function parsePayoutAddressHold(value: unknown): ParticipantPayoutAddressHold | null {
  const record = objectValue(value);
  const address = textValue(record.address).trim();
  if (!address) return null;
  return { address, since: textValue(record.since) || null };
}

export function parsePostClaim(value: unknown): PostClaim | null {
  const record = objectValue(value);
  const requestId = textValue(record.requestId);
  const url = textValue(record.url);
  if (!requestId || !url) return null;
  const status: PostClaimStatus = record.status === "accepted" || record.status === "rejected" ? record.status : "received";
  return {
    createdAt: textValue(record.createdAt),
    duplicate: record.duplicate === true,
    reasonCode: textValue(record.reasonCode) || null,
    requestId,
    status,
    tweetId: textValue(record.tweetId),
    url,
  };
}

export function parseParticipantView(value: unknown): ParticipantView | null {
  const record = objectValue(value);
  const identity = objectValue(record.identity);
  const xUserId = textValue(identity.xUserId) || (typeof identity.xUserId === "number" ? String(identity.xUserId) : "");
  const handle = textValue(identity.handle).replace(/^@/, "").trim();
  const admission = parseAdmission(record.admission);
  if (!xUserId || !handle || !admission) return null;
  const summary = objectValue(record.summary);
  return {
    admission,
    canSubmitAddress: record.canSubmitAddress === true,
    canSubmitPost: record.canSubmitPost === true,
    identity: {
      avatarUrl: textValue(identity.avatarUrl) || null,
      displayName: textValue(identity.displayName) || `@${handle}`,
      handle,
      xUserId,
    },
    payoutAddress: parsePayoutAddress(record.payoutAddress),
    payoutAddressHold: parsePayoutAddressHold(record.payoutAddressHold),
    pendingPayoutAddress: parsePayoutAddress(record.pendingPayoutAddress),
    postClaims: arrayValue(record.postClaims)
      .map(parsePostClaim)
      .filter((claim): claim is PostClaim => claim !== null),
    rewards: objectValue(record.rewards),
    summary: {
      countedPosts: lamportsOrCount(summary.countedPosts),
      paidLamports: lamportsOrCount(summary.paidLamports),
      reserveLamports: lamportsOrCount(summary.reserveLamports),
    },
  };
}

function lamportsOrCount(value: unknown): number {
  const direct = numberValue(value);
  if (direct !== null) return Math.max(0, direct);
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return 0;
}

export function isPayoutAddressErrorCode(value: unknown): value is PayoutAddressErrorCode {
  return typeof value === "string" && (PAYOUT_ADDRESS_ERROR_CODES as readonly string[]).includes(value);
}

/** Maps a failure code from the gateway or read API to what the page shows. Never passes an unknown code through. */
export function payoutAddressFailureStatus(code: string | null): PayoutAddressFailureStatus {
  if (isPayoutAddressErrorCode(code)) return code;
  if (code !== null && PAYOUT_ADDRESS_RELOAD_CODES.includes(code)) return "save_reload_required";
  return "save_unavailable";
}

export function isSignInRefusalCode(value: unknown): value is SignInRefusalCode {
  return typeof value === "string" && (SIGN_IN_REFUSAL_CODES as readonly string[]).includes(value);
}

/**
 * A submitted link must look like an X/Twitter status URL before it reaches
 * the gateway. This is a cheap client-side shape check only; the read API
 * runs the authoritative canonicalisation and may still answer
 * `post_url_invalid` for a link that passes this check (a private account, a
 * suspended handle, and similar cases this regex cannot see).
 */
export const X_POST_STATUS_URL = /^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/[A-Za-z0-9_]{1,15}\/status\/\d+\/?(?:\?[^\s#]*)?(?:#[^\s]*)?$/i;

export function isPostUrlShapeValid(value: string): boolean {
  return X_POST_STATUS_URL.test(value.trim());
}

/**
 * Failure codes `POST /participant/post-claims` may answer with, checked
 * before any paid TwitterAPI/LLM call runs, plus the shared session and
 * admission codes. A settled outcome (`accepted`/`rejected`/`duplicate`)
 * comes back as 200 and is not one of these.
 */
export const POST_CLAIM_ERROR_CODES = [
  "post_submission_closed",
  "post_url_invalid",
  "post_claim_rate_limited",
  "post_claim_daily_budget_exhausted",
  "participant_session_invalid",
  "participant_access_closed",
  "participant_not_admitted",
  "participant_not_eligible",
  "payout_address_not_eligible",
] as const;

export type PostClaimErrorCode = (typeof POST_CLAIM_ERROR_CODES)[number];

/** Codes that mean the form's own request is broken (a malformed or reused request id, or a body too large). */
const POST_CLAIM_RELOAD_CODES: readonly string[] = [
  "invalid_request_id",
  "post_claim_request_conflict",
  "participant_request_too_large",
];

/**
 * A failed submit as the Add-post block shows it. `post_reload_required` asks
 * for a reload; `post_submission_unavailable` asks to try again later and
 * also covers `participant_access_unavailable`, `participant_upstream_unavailable`
 * (after the one same-request-id retry), `no_active_reward_program` and any
 * code this build does not know.
 */
export type PostClaimFailureStatus = PostClaimErrorCode | "post_reload_required" | "post_submission_unavailable";

/** Reason codes a settled `rejected` outcome may carry. Any other value reads as a generic refusal. */
export const POST_CLAIM_REJECTION_REASONS = [
  "post_not_found",
  "post_not_authored_by_participant",
  "post_missing_program_mention",
  "post_before_program_start",
  "x_fetch_unavailable",
] as const;

export type PostClaimRejectionReason = (typeof POST_CLAIM_REJECTION_REASONS)[number];

/** Result of the `/me` submit-post action, as the Add-post block consumes it. */
export type PostClaimSubmitResult =
  | { status: "accepted" | "rejected" | "duplicate"; reasonCode: string | null; claim: PostClaim }
  | { status: PostClaimFailureStatus; retryAfterSeconds?: number | null };

export function isPostClaimErrorCode(value: unknown): value is PostClaimErrorCode {
  return typeof value === "string" && (POST_CLAIM_ERROR_CODES as readonly string[]).includes(value);
}

/** Maps a failure code from the gateway or read API to what the page shows. Never passes an unknown code through. */
export function postClaimFailureStatus(code: string | null): PostClaimFailureStatus {
  if (isPostClaimErrorCode(code)) return code;
  if (code !== null && POST_CLAIM_RELOAD_CODES.includes(code)) return "post_reload_required";
  return "post_submission_unavailable";
}

/** Personal Reward notifications (`/api/public/v1/participant/notifications`, contract v1). */
export const PARTICIPANT_NOTIFICATION_TYPES = [
  "post_accepted",
  "post_held",
  "post_rejected",
  "reward_earned",
  "payout_sent",
  "payout_failed",
  "payout_address_saved",
  "payout_address_changed",
] as const;

export type ParticipantNotificationType = (typeof PARTICIPANT_NOTIFICATION_TYPES)[number];

export type ParticipantNotification = {
  address: string | null;
  amountLamports: number | null;
  id: string;
  occurredAt: string;
  postUrl: string | null;
  reasonCode: string | null;
  source: string | null;
  txSignature: string | null;
  type: ParticipantNotificationType;
};

/** The items of a notifications answer; unknown types and malformed rows are dropped. Null when the answer is not the contract. */
export function parseParticipantNotifications(value: unknown): ParticipantNotification[] | null {
  const record = objectValue(value);
  if (record.contract !== "participant_notifications_v1" || !Array.isArray(record.items)) return null;
  const items: ParticipantNotification[] = [];
  for (const raw of arrayValue(record.items)) {
    const row = objectValue(raw);
    const type = textValue(row.type) as ParticipantNotificationType;
    const id = textValue(row.id);
    const occurredAt = textValue(row.occurredAt);
    if (!id || !occurredAt || !PARTICIPANT_NOTIFICATION_TYPES.includes(type)) continue;
    const lamports = textValue(row.amountLamports);
    items.push({
      address: textValue(row.address) || null,
      amountLamports: lamports && /^[0-9]+$/.test(lamports) ? Number(lamports) : null,
      id,
      occurredAt,
      postUrl: /^https:\/\/x\.com\//.test(textValue(row.postUrl)) ? textValue(row.postUrl) : null,
      reasonCode: textValue(row.reasonCode) || null,
      source: textValue(row.source) || null,
      txSignature: /^[1-9A-HJ-NP-Za-km-z]{32,100}$/.test(textValue(row.txSignature)) ? textValue(row.txSignature) : null,
      type,
    });
  }
  return items;
}
