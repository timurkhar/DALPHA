"use client";

import type { CSSProperties } from "react";
import { TelegramLogoIcon, XLogoIcon } from "@phosphor-icons/react";
import Link from "next/link";

import { EntityAvatar } from "@/components/entity-avatar";
import { MeasuredSignalCard } from "@/components/product-ui/measured-signal-card";
import { arrayValue, numberValue, objectValue, textValue, type JsonObject } from "@/lib/contracts";
import { measuredSignalFromPublicItem } from "@/lib/measured-signals";

import styles from "./reward-signal-card.module.css";
import { SamplePaymentButton } from "./sample-payment-button";

type RewardPresentation = {
  amount: string;
  label: string;
  note: string;
  progress: 0 | 1 | 2 | 3 | 4;
  state: "pending" | "ready" | "paid" | "held" | "excluded" | "not_allocated";
};

export function RewardSignalCard({
  online,
  row,
  variant = "board",
}: {
  online: boolean;
  row: JsonObject;
  /**
   * "participant" is the card on the participant's own page (`/me` v2): only
   * the post link, the post time in the post header, and columns sized by the
   * card's own width with a narrower reward journey. The default "board" is
   * the `/rewards` card, unchanged.
   */
  variant?: "board" | "participant";
}) {
  const participant = variant === "participant";
  const signal = measuredSignalFromPublicItem(objectValue(row.signal), {
    actorKey: textValue(row.actorKey),
    displayName: textValue(row.displayName),
    handle: textValue(row.handle),
    imageUrl: textValue(row.imageUrl) || null,
    platform: textValue(row.platform, "x"),
  });
  const reward = rewardPresentation(row);
  const actorKey = textValue(row.actorKey);
  const fallbackHandle = textValue(row.handle) || (actorKey.startsWith("x:") ? actorKey.slice(2) : "");
  const fallbackPlatform = textValue(row.platform) || (actorKey.startsWith("x:") || actorKey.startsWith("actor:x:") ? "X / Twitter" : "Source");
  const card = !signal ? <article className={styles.fallbackCard}>
    <section className={styles.fallbackPost}>
      <div className={styles.fallbackAuthor}>
        <EntityAvatar className={styles.fallbackAvatar} imageUrl={textValue(row.imageUrl) || null} label={fallbackHandle.slice(0, 2).toUpperCase() || "W"} seed={`reward:${textValue(row.actorKey)}`} shape="circle" />
        <span><strong>{fallbackHandle ? `@${fallbackHandle}` : "DALPHA contributor"}</strong><small>{fallbackPlatform} · DALPHA contributor</small></span>
      </div>
      <p>Post details unavailable in the loaded source.</p>
      <div className={styles.fallbackActions}>
        {row.samplePost === true ? <span>Example post</span> : textValue(row.artifactUrl)
          ? <a href={textValue(row.artifactUrl)} rel="noreferrer" target="_blank">{textValue(row.platform).toLowerCase() === "telegram" ? <TelegramLogoIcon aria-hidden="true" size={13} /> : <XLogoIcon aria-hidden="true" size={12} />} Open post</a>
          : <span>Post link unavailable</span>}
        {/* The participant's own page keeps only the post link. */}
        {textValue(row.handle) && !participant ? <Link href={`/accounts/${encodeURIComponent(textValue(row.handle))}`}>Open account</Link> : null}
      </div>
    </section>
    <RewardStatusRail online={online} reward={reward} row={row} />
  </article> : (
    <MeasuredSignalCard
      bodyLineLimit={4}
      mobileLayout={participant ? undefined : "compact"}
      signal={signal}
      sideRail={<RewardStatusRail online={online} reward={reward} row={row} />}
      variant={participant ? "participant" : undefined}
    />
  );
  if (!participant) return <div className={styles.boardCard}>{card}</div>;
  // The amount's length lets the narrower rail keep it on one line (see the CSS).
  const amountStyle = {
    "--reward-amount-chars": String(reward.amount.length + (reward.state === "paid" ? 2 : 0)),
  } as CSSProperties & Record<`--${string}`, string>;
  return <div className={styles.participantCard} style={amountStyle}>{card}</div>;
}

function RewardStatusRail({
  online,
  reward,
  row,
}: {
  online: boolean;
  reward: RewardPresentation;
  row: JsonObject;
}) {
  const progressStyle = {
    "--reward-progress": `${reward.progress / 4 * 100}%`,
  } as CSSProperties & Record<`--${string}`, string>;
  const simulationProof = textValue(row.simulationProofId);
  const impactEarned = numberValue(row.impactRewardLamports);
  const impactState = textValue(row.impactRewardState);
  const baseReward = numberValue(row.baseRewardLamports ?? row.allocatedLamports);
  const preliminaryBase = numberValue(row.preliminaryBaseRewardLamports ?? row.provisionalRewardLamports);

  return (
    <aside
      aria-label="DALPHA reward progress"
      className={styles.rewardRail}
      data-state={reward.state}
    >
      <div className={styles.rewardLead}>
        <strong>{reward.label}</strong>
        {reward.state === "paid" && row.samplePost === true
          ? <SamplePaymentButton amount={reward.amount} className={styles.paidAmountLink} row={row}>{reward.amount}<small>Sample TX</small></SamplePaymentButton>
          : <b>{reward.amount}</b>}
        {reward.note ? <p>{reward.note}</p> : null}
      </div>
      <div className={styles.progress} data-step={reward.progress} style={progressStyle}>
        <div aria-hidden="true" className={styles.progressLine}><i /></div>
        <ol>
          {['Intake', 'Review', 'Allocated', 'Ready', 'Paid'].map((label, index) => (
            <li data-active={index === reward.progress || undefined} data-complete={index <= reward.progress || undefined} key={label}>
              <i aria-hidden="true" />
              <span>{label}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className={styles.rewardBreakdown}>
        <div className={styles.rewardBreakdownRow}>
          <span>{baseReward === null && preliminaryBase !== null ? "Preliminary Base" : "Base reward"}</span>
          <div className={styles.rewardValue}><strong>{baseReward !== null ? formatSol(baseReward) : preliminaryBase !== null ? `≈ ${formatSol(preliminaryBase)}` : "—"}</strong><RewardPaymentLinks kind="base" online={online} row={row} /></div>
        </div>
        <div className={styles.rewardBreakdownRow}>
          <span>Impact earned</span>
          <div className={styles.rewardValue}><strong>{impactEarned === null ? "—" : formatSol(impactEarned)}</strong><RewardPaymentLinks kind="impact" online={online} row={row} /></div>
        </div>
        {impactEarned === null && impactState === "observing" ? <small>Measuring reach</small>
          : impactEarned === null && impactState === "pending_runtime" ? <small>Impact starts after the epoch closes</small>
          : null}
      </div>
      {simulationProof ? <footer>
        <button className={styles.proofButton} onClick={() => void navigator.clipboard?.writeText(simulationProof)} title={simulationProof} type="button">Simulation proof</button>
      </footer> : null}
    </aside>
  );
}

function RewardPaymentLinks({ kind, online, row }: { kind: "base" | "impact"; online: boolean; row: JsonObject }) {
  if (!online || row.samplePost === true || textValue(row.settlementMode) === "simulation" || textValue(row.simulationProofId)) return null;
  const legacyKind = textValue(row.rewardKind, "base");
  const legacySignature = textValue(row.transactionSignature);
  const transactions = Array.isArray(row.paymentTransactions)
    ? arrayValue(row.paymentTransactions).filter((transaction) => textValue(transaction.rewardKind) === kind)
    : legacyKind === kind && textValue(row.stage) === "paid" && legacySignature
      ? [{ transactionSignature: legacySignature, transactionIndex: 1 }]
      : [];
  const seen = new Set<string>();
  const unique = transactions.filter((transaction) => {
    const signature = textValue(transaction.transactionSignature);
    if (!signature || seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
  if (!unique.length) return null;
  const count = numberValue(objectValue(row.paymentTransactionCounts)[kind]) ?? unique.length;
  const label = kind === "base" ? "Base" : "Impact";
  return <span className={styles.paymentLinks}>
    {(numberValue(unique[0].transactionIndex) ?? 1) > 1 ? <span aria-hidden="true">…</span> : null}
    {unique.map((transaction, index) => {
      const signature = textValue(transaction.transactionSignature);
      const ordinal = numberValue(transaction.transactionIndex) ?? index + 1;
      return <a aria-label={`${label} payment ${ordinal}. Open Solscan transaction`} href={`https://solscan.io/tx/${encodeURIComponent(signature)}`} key={signature} rel="noreferrer" target="_blank">{count > 1 ? `TX ${ordinal}` : "TX"}</a>;
    })}
  </span>;
}

function rewardPresentation(row: JsonObject): RewardPresentation {
  const stage = textValue(row.stage);
  const paidLamports = numberValue(row.paidLamports);
  const allocatedLamports = numberValue(row.allocatedLamports);
  const provisionalLamports = numberValue(row.provisionalRewardLamports);
  if (paidLamports !== null || stage === "paid") {
    return {
      amount: paidLamports === null ? "Paid" : formatSol(paidLamports),
      label: "Paid",
      note: row.samplePost === true ? "Example payment · no real transaction." : "Transfer finalized and reconciled on Solana.",
      progress: 4,
      state: "paid",
    };
  }
  if (stage === "not_allocated" && allocatedLamports === 0) {
    const reasons = Array.isArray(row.reasonCodes) ? row.reasonCodes : [];
    return {
      amount: formatSol(0),
      label: "Base not allocated",
      note: reasons.includes("author_24h_cap_exhausted")
        ? "24h author cap reached."
        : "This epoch's Base allocation is zero.",
      progress: 2,
      state: "not_allocated",
    };
  }
  if (stage === "ready_for_payout") {
    return {
      amount: allocatedLamports === null ? "Not allocated" : formatSol(allocatedLamports),
      label: "Ready for payout",
      note: allocatedLamports === null ? "Final allocation is not available yet." : "Allocation finalized · transfer not sent.",
      progress: 3,
      state: "ready",
    };
  }
  if (stage === "awaiting_wallet") {
    return {
      amount: allocatedLamports === null ? "Reserved" : formatSol(allocatedLamports),
      label: "Awaiting wallet",
      note: "Allocation finalized and reserved for this author until a destination is confirmed.",
      progress: 2,
      state: "held",
    };
  }
  if (stage === "held") {
    return {
      amount: "Not allocated",
      label: "Review needed",
      note: rewardStatusNote(row),
      progress: 1,
      state: "held",
    };
  }
  if (stage === "excluded") {
    return {
      amount: "Not allocated",
      label: "Not eligible",
      note: rewardStatusNote(row),
      progress: 1,
      state: "excluded",
    };
  }
  if (provisionalLamports !== null) {
    return {
      amount: `≈ ${formatSol(provisionalLamports)}`,
      label: "Preliminary reward",
      note: stage === "security_review"
        ? "Final checks in progress · recalculates until the epoch closes."
        : "Still under review · recalculates until the epoch closes.",
      progress: stage === "security_review" ? 1 : stage === "metrics_wait" || stage === "evidence_building" ? 1 : 0,
      state: "pending",
    };
  }
  if (stage === "security_review") {
    return {
      amount: "Estimating",
      label: "Final checks",
      note: "Evidence passed contribution review; the epoch estimate is not available yet.",
      progress: 1,
      state: "pending",
    };
  }
  return {
    amount: "Estimating",
    label: stage === "metrics_wait" ? "Waiting for metrics" : "Under review",
    note: stage === "metrics_wait"
      ? "Outcome evidence is still maturing before reward review can continue."
      : "Authorship and contribution evidence are being checked.",
    progress: stage === "metrics_wait" || stage === "evidence_building" ? 1 : 0,
    state: "pending",
  };
}

export function rewardStatusNote(row: JsonObject): string {
  const stage = textValue(row.stage);
  if (stage !== "held" && stage !== "excluded") return "";
  const reasons = Array.isArray(row.reasonCodes) ? row.reasonCodes : [];
  if (stage === "excluded") {
    if (reasons.includes("exact_duplicate_detected")) return "This post duplicates a contribution already reviewed.";
    if (reasons.includes("copy_family_conflict") || reasons.includes("semantic_copypasta_detected")) return "Copied content is not eligible for a reward.";
    if (reasons.includes("spam_pattern_detected")) return "This post was excluded because of a spam pattern.";
    return "This contribution was excluded from the current reward cycle.";
  }
  if (reasons.includes("contribution_type_unknown")) return "DALPHA could not determine this post’s contribution type. No Base reward has been allocated yet.";
  if (reasons.includes("authorship_unverified")) return "The post's authorship needs verification before a reward can be allocated.";
  if (reasons.includes("artifact_deleted_or_unavailable") || reasons.includes("source_artifact_unverified")) return "The original post could not be verified, so no reward has been allocated.";
  if (reasons.includes("program_identity_unverified") || reasons.includes("exact_dalpha_reference_unverified")) return "The post's reference to DALPHA needs verification before a reward can be allocated.";
  if (reasons.includes("source_relation_unverified") || reasons.includes("semantic_relation_mismatch")) return "The post's connection to the contribution needs verification before a reward can be allocated.";
  if (reasons.includes("uniqueness_unknown") || reasons.includes("copy_pattern_unknown") || reasons.includes("copy_pattern_paraphrase")) return "The post's originality needs more review before a reward can be allocated.";
  if (reasons.includes("coordination_risk_likely")) return "Possible coordinated activity needs review before a reward can be allocated.";
  if (reasons.includes("source_evidence_stale") || reasons.includes("source_freshness_unknown")) return "Up-to-date post evidence is needed before a reward can be allocated.";
  if (reasons.includes("processing_failed")) return "The review could not finish, so no reward has been allocated.";
  if (reasons.includes("retry_pending")) return "The review is waiting for another attempt; no reward has been allocated yet.";
  return "This contribution needs more review before a reward can be allocated.";
}

function formatSol(lamports: number): string {
  return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(lamports / 1_000_000_000)} SOL`;
}
