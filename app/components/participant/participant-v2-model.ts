import { currentRewardRows } from "@/app/rewards/reward-epoch-clock";
import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";
import type { ParticipantView, PostClaim, PostClaimSubmitResult } from "@/lib/participant-contract";

import { groupRowsByEpochNumber, mergeQueueAndTransactions } from "./reward-row-adapters";

/**
 * Pure presentation helpers for the participant page v2 study
 * (`/design-system/participant-profile/v2`). Nothing here reads the network or
 * decides eligibility; it only shapes the `/participant/me` view (whose
 * `rewards` object is the `/rewards` payload filtered to one participant) for
 * the page. Not used by `/me` until the operator approves the study.
 */

export type ParticipantIdentityV2 = { avatarUrl: string | null; displayName: string; handle: string };

/** The payout-address display rule of the v2 page: first four and last four characters. */
export function truncateAddress(address: string): string {
  const value = address.trim();
  return value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value;
}

/** A moment as "YYYY-MM-DD HH:MM UTC"; a missing value reads as the end of the review period. */
export function utcText(value: string | null): string {
  if (!value) return "the end of the review period";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : `${parsed.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

/** The SOL figure without its unit, so the unit can be set smaller beside it. */
export function solAmount(lamports: number): string {
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(lamports / 1_000_000_000);
}

export function solText(lamports: number): string {
  return `${solAmount(lamports)} SOL`;
}

/** The program pays nothing real while its fund runs in simulation, which the page must say plainly. */
export function isSimulationProgram(rewards: JsonObject | null | undefined): boolean {
  return textValue(rewards?.fundMode) === "simulation";
}

/** Ticker and mint of the active program token, or the identity-only hint of a paused one. */
export function programToken(rewards: JsonObject | null | undefined): { mint: string; ticker: string } {
  const token = objectValue(rewards?.token);
  const hint = objectValue(rewards?.programTokenHint);
  return {
    mint: textValue(token.mint) || textValue(hint.mint),
    ticker: (textValue(token.ticker) || textValue(hint.ticker)).replace(/^\$+/, ""),
  };
}

/** `$DALPHA` when the program token is known, otherwise the plain product name. */
export function programCashtag(rewards: JsonObject | null | undefined): string {
  const { ticker } = programToken(rewards);
  return ticker ? `$${ticker}` : "DALPHA";
}

export type ParticipantActivity = {
  /** Rows still in review for the running epoch. */
  current: JsonObject[];
  /** Rows still in review that belong to an earlier epoch. */
  stillInReview: JsonObject[];
  /** Everything else, newest epoch first. */
  history: Array<{ epochNumber: number | null; items: JsonObject[] }>;
  historyRowCount: number;
  /** Web submissions still being checked or sent during the running epoch. */
  currentClaims: PostClaim[];
  earlierClaims: PostClaim[];
  currentEpochNumber: number | null;
};

/**
 * Splits the participant's reward rows the way `/rewards` reads them: the
 * same merge of `queue` and `transactions`, the same in-review stage set
 * (`currentRewardRows`), and the running epoch from `currentEpochSummary`.
 * Rows in review from an earlier epoch stay with the running epoch as "still
 * in review", like the `/rewards` section of that name, so History only holds
 * settled rows.
 */
export function splitParticipantActivity(rewards: JsonObject, claims: PostClaim[]): ParticipantActivity {
  const rows = mergeQueueAndTransactions(arrayValue(rewards.queue), arrayValue(rewards.transactions));
  const epoch = objectValue(rewards.currentEpochSummary);
  const currentEpochNumber = numberValue(epoch.epoch_number);
  const epochStartedAt = Date.parse(textValue(epoch.starts_at));
  const inReview = new Set(currentRewardRows(rows));
  const current = rows.filter((row) => inReview.has(row) && currentEpochNumber !== null && numberValue(row.epochNumber) === currentEpochNumber);
  const currentSet = new Set(current);
  const stillInReview = rows.filter((row) => inReview.has(row) && !currentSet.has(row));
  const settled = rows.filter((row) => !inReview.has(row));
  const currentClaims = claims.filter((claim) => claim.status === "received"
    || (Number.isFinite(epochStartedAt) && Date.parse(claim.createdAt) >= epochStartedAt));
  const currentClaimSet = new Set(currentClaims);
  return {
    current,
    currentClaims,
    currentEpochNumber,
    earlierClaims: claims.filter((claim) => !currentClaimSet.has(claim)),
    history: groupRowsByEpochNumber(settled),
    historyRowCount: settled.length,
    stillInReview,
  };
}

export type ParticipantStepId = "address" | "post" | "submit";
export type ParticipantStep = { detail: string; done: boolean; id: ParticipantStepId; title: string };

/**
 * The three onboarding steps. A post can only be seen once DALPHA has it, so
 * "posted" and "submitted" both complete when a submission is being checked
 * or was counted, or when a counted post exists (DALPHA also finds posts on
 * its own). A refused submission completes neither.
 */
export function participantSteps({
  cashtag,
  claims,
  payoutAddress,
  view,
}: {
  cashtag: string;
  claims: PostClaim[];
  payoutAddress: string | null;
  view: ParticipantView;
}): ParticipantStep[] {
  const rowCount = arrayValue(view.rewards.queue).length + arrayValue(view.rewards.transactions).length;
  const counted = view.summary.countedPosts > 0 || rowCount > 0;
  const liveClaim = claims.some((claim) => claim.status !== "rejected");
  const checking = claims.some((claim) => claim.status === "received");
  const posted = counted || liveClaim;
  return [
    {
      detail: payoutAddress ? `Saved · ${truncateAddress(payoutAddress)}` : "The Solana wallet your rewards are sent to.",
      done: payoutAddress !== null,
      id: "address",
      title: "Add a payout address",
    },
    {
      detail: posted
        ? checking && !counted ? "We're checking your post." : countedPostsLabel(Math.max(1, view.summary.countedPosts))
        : `Mention ${cashtag} or its contract address, in your own words.`,
      done: posted,
      id: "post",
      title: "Post about DALPHA on X",
    },
    {
      detail: liveClaim ? "Link submitted." : counted ? "DALPHA found your post on its own." : "Paste it below so we can check it.",
      done: posted,
      id: "submit",
      title: "Submit the post link",
    },
  ];
}

export function countedPostsLabel(count: number): string {
  return `${new Intl.NumberFormat("en-US").format(count)} ${count === 1 ? "post" : "posts"} counted.`;
}

export type ClaimPresentation = {
  chip: "Checking" | "Accepted" | "Not counted";
  reason: string;
  tone: "neutral" | "positive";
};

/** One web submission as a compact row: a chip and a one-line reason. */
export function claimPresentation(claim: PostClaim, cashtag: string): ClaimPresentation {
  if (claim.status === "received") return { chip: "Checking", reason: "We're checking this post.", tone: "neutral" };
  if (claim.status === "accepted") return { chip: "Accepted", reason: "Passed the checks and joined the review epoch.", tone: "positive" };
  return { chip: "Not counted", reason: rejectionReason(claim.reasonCode, cashtag), tone: "neutral" };
}

function rejectionReason(reasonCode: string | null, cashtag: string): string {
  switch (reasonCode) {
    case "post_not_found": return "We couldn't find this post on X.";
    case "post_not_authored_by_participant": return "It was posted from a different X account.";
    case "post_missing_program_mention": return `It doesn't mention ${cashtag} or its contract address.`;
    case "post_before_program_start": return "It was posted before the program started.";
    case "x_fetch_unavailable": return "X didn't answer while we checked it.";
    default: return "It doesn't meet the program rules.";
  }
}

export type PostResultCopy = { reauth?: true; text: string; tone: "positive" | "warning" | "negative" };

/** The composer's answer after a submission, as one plain sentence. The participant never sees a code. */
export function postResultCopy(result: PostClaimSubmitResult, context: { cashtag: string; handle: string }): PostResultCopy {
  if (result.status === "accepted") return { text: "Added. You'll find it under This epoch below.", tone: "positive" };
  if (result.status === "duplicate") {
    if (result.claim.status === "accepted") return { text: "You already submitted this post. It's in your activity.", tone: "positive" };
    if (result.claim.status === "received") return { text: "This post is still being checked. Look again in a minute.", tone: "warning" };
    return { text: "You already submitted this post. Its result is in your activity.", tone: "warning" };
  }
  if (result.status === "rejected") {
    switch (result.reasonCode) {
      case "post_not_found": return { text: "We couldn't find that post on X. Check the link and try again.", tone: "negative" };
      case "post_not_authored_by_participant": return { text: `That post is from a different X account. Submit one posted by @${context.handle}.`, tone: "negative" };
      case "post_missing_program_mention": return { text: `That post doesn't mention ${context.cashtag} or its contract address.`, tone: "negative" };
      case "post_before_program_start": return { text: "That post was published before the program started.", tone: "negative" };
      case "x_fetch_unavailable": return { text: "X didn't answer while we checked the post. Try again later.", tone: "warning" };
      default: return { text: "This post wasn't counted. Its reason is in your activity.", tone: "negative" };
    }
  }
  switch (result.status) {
    case "post_url_invalid": return { text: "Paste a link to one X post, like x.com/yourname/status/123.", tone: "negative" };
    case "post_submission_closed": return { text: "Submitting posts is paused right now.", tone: "warning" };
    case "post_claim_rate_limited": return {
      text: result.retryAfterSeconds
        ? `That's the submission limit for now. Try again in about ${Math.max(1, Math.ceil(result.retryAfterSeconds / 60))} minutes.`
        : "That's the submission limit for now. Try again later.",
      tone: "warning",
    };
    case "post_claim_daily_budget_exhausted": return { text: "Today's check limit is used up. Try again tomorrow.", tone: "warning" };
    case "participant_session_invalid": return { reauth: true, text: "Your session ended. Sign in again to submit this post.", tone: "warning" };
    case "participant_access_closed": return { text: "Sign-in is closed right now, so the post can't be checked.", tone: "warning" };
    case "participant_not_admitted": return { text: "This X account isn't part of the reward program yet.", tone: "negative" };
    case "post_reload_required": return { text: "Something went wrong with this form. Reload the page and try again.", tone: "warning" };
    default: return { text: "We couldn't check your post right now. Try again in a few minutes.", tone: "warning" };
  }
}

/** A UUID v4 for idempotent submissions, with a fallback where `randomUUID` is missing. */
export function newRequestId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** `x.com/handle/…12345` for a compact row: the author and the end of the post id. The full URL stays in the link. */
export function shortPostPath(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/$/, "");
    const [, handle, , id] = path.split("/");
    if (handle && id) return `x.com/${handle}/${id.length > 6 ? `…${id.slice(-5)}` : id}`;
    return `${parsed.host}${path}`;
  } catch {
    return url;
  }
}
