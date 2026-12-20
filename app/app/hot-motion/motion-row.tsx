import {
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";

import { ChainMark } from "@/components/chain-mark";
import { CopyTokenAddress } from "@/components/copy-token-address";
import { EntityAvatar } from "@/components/entity-avatar";
import { SemanticBadge } from "@/components/product-ui/product-ui";
import { chainBadgeLabel } from "@/lib/chain-identity";
import {
  entityHref,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";

import styles from "./hot-motion.module.css";

/* The list variant carries the same evidence as the card — rank, identity,
   attention, source movement, mentions and the mint — in one scannable row. */
export function MotionRow({
  active,
  motion,
  rank,
}: {
  active: boolean;
  motion: JsonObject;
  rank: number;
}) {
  const ticker = textValue(motion.ticker) || textValue(motion.title).replace(/^\$/, "") || "TOKEN";
  const mint = textValue(objectValue(motion.object).key);
  const state = textValue(motion.state, "rising");
  const attention = numberValue(motion.attentionShare) ?? 0;
  const momentum = numberValue(motion.momentum) ?? 0;
  const authors = numberValue(motion.independentAuthors) ?? 0;
  const recentAuthors = numberValue(motion.recentIndependentAuthors) ?? 0;
  const previousAuthors = numberValue(motion.previousIndependentAuthors) ?? 0;
  const mentions = numberValue(motion.mentions) ?? 0;
  const tokenHref = entityHref(motion.object) ?? `/tokens/${encodeURIComponent(mint)}`;
  const imageUrl = textValue(motion.imageUrl) || textValue(objectValue(motion.object).imageUrl);
  const chainRef = textValue(objectValue(motion.object).chainRef, "solana:mainnet");
  const latestEvidenceAt = textValue(motion.eventAt);
  const growth = sourceGrowth(momentum, recentAuthors, previousAuthors);

  return (
    <article className={`${styles.row} ${active ? styles.rowActive : ""}`} data-state={stateLabel(state).toLowerCase()}>
      <span className={styles.rowRank}>{String(rank).padStart(2, "0")}</span>

      <div className={styles.rowIdentity}>
        <EntityAvatar className={styles.rowMark} imageUrl={imageUrl} label={ticker.slice(0, 2).toUpperCase()} seed={`token:${mint}`} />
        <div className={styles.rowIdentityText}>
          <Link className={styles.rowTitle} href={tokenHref}>${ticker}</Link>
          <small>
            <SemanticBadge tone="asset"><ChainMark chainRef={chainRef} size={11} />{chainBadgeLabel(chainRef)}</SemanticBadge>
            <b className={styles.state}>{stateLabel(state)}</b>
          </small>
        </div>
      </div>

      <div className={styles.rowMetrics}>
        <span className={styles.rowMetric}>
          <strong className={styles.rowAttention}>{formatNumber(attention)}%</strong>
          <small>attention</small>
        </span>

        <span className={styles.rowMetric}>
          <strong className={`${styles.change} ${momentum < 0 ? styles.down : ""}`}>
            {momentum < 0 ? <TrendingDown size={13} /> : <TrendingUp size={13} />}
            {growth.value}
          </strong>
          <small>{growth.label}</small>
        </span>

        <span className={styles.rowMetric}><strong>{formatNumber(authors)}</strong><small>sources</small></span>
        <span className={styles.rowMetric}><strong>{formatNumber(mentions)}</strong><small>mentions</small></span>
        <span className={styles.rowMetric}>
          <strong><time dateTime={latestEvidenceAt}>{relativeTime(latestEvidenceAt)}</time></strong>
          <small>last evidence</small>
        </span>
      </div>

      <div className={styles.rowActions}>
        <CopyTokenAddress address={mint} className={styles.rowCopy} label={shortMint(mint)} />
        <Link className={styles.tokenAction} href={tokenHref}>Open</Link>
      </div>
    </article>
  );
}

function relativeTime(value: string): string {
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) return "Unavailable";
  const minutes = Math.max(0, Math.round((Date.now() - milliseconds) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

function stateLabel(state: string) {
  const value = state.toLowerCase();
  if (value.includes("cool")) return "Cooling";
  if (value.includes("hot") || value.includes("surge")) return "Hot";
  if (value.includes("new")) return "New";
  return "Rising";
}

function shortMint(value: string) {
  return value.length > 14 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value || "mint";
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

function signedPercent(value: number) {
  return `${value >= 0 ? "+" : ""}${formatNumber(value)}%`;
}

function sourceGrowth(momentum: number, recentAuthors: number, previousAuthors: number) {
  if (previousAuthors === 0 && recentAuthors > 0) {
    return { label: "new sources", value: `+${formatNumber(recentAuthors)}` };
  }
  if (momentum === 0) {
    return { label: "source change", value: "No change" };
  }
  return { label: "source change", value: signedPercent(momentum) };
}
