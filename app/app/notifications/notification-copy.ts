import type { NotificationMarkKind } from "@/components/procedural-mark";
import type { ParticipantNotification } from "@/lib/participant-contract";

/** Plain English for each personal notification; shared by the page, the bell and browser alerts. */
export type NotificationCopy = { body: string; mark: NotificationMarkKind; title: string };

const REJECTION_REASONS: Record<string, string> = {
  claim_review_unavailable: "The review couldn't run. Submit the post again later.",
  post_missing_program_mention: "The post doesn't mention the reward program.",
  post_not_authored_by_participant: "The post isn't from your X account.",
  post_not_found: "We couldn't find this post on X.",
  x_fetch_unavailable: "X didn't respond while we checked the post. Submit it again later.",
};

export function formatSol(lamports: number | null): string {
  if (lamports === null) return "a reward";
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 }).format(lamports / 1_000_000_000)} SOL`;
}

export function shortAddress(address: string | null): string {
  if (!address) return "your address";
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

export function notificationCopy(item: ParticipantNotification): NotificationCopy {
  switch (item.type) {
    case "post_accepted":
      return { mark: "post-review", title: "Post accepted", body: "Your post was accepted and is being counted." };
    case "post_held":
      return { mark: "post-review", title: "Post on hold", body: "Your post is on hold for a manual review." };
    case "post_rejected":
      return {
        mark: "post-review",
        title: "Post turned down",
        body: (item.reasonCode && REJECTION_REASONS[item.reasonCode]) || "The post didn't qualify for a reward.",
      };
    case "reward_earned":
      return { mark: "post-counted", title: "Post counted", body: `Your post earned ${formatSol(item.amountLamports)}.` };
    case "payout_sent":
      return { mark: "payout", title: "Payout sent", body: `${formatSol(item.amountLamports)} was sent to your payout address.` };
    case "payout_failed":
      return {
        mark: "payout",
        title: "Payout not sent",
        body: `A payout of ${formatSol(item.amountLamports)} could not be sent. It stays in your reserve.`,
      };
    case "payout_address_saved":
      return { mark: "payout-address", title: "Payout address saved", body: `Payouts go to ${shortAddress(item.address)}.` };
    case "payout_address_changed":
      return { mark: "payout-address", title: "Payout address changed", body: `Payouts now go to ${shortAddress(item.address)}.` };
  }
}
