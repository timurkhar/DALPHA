import {
  MessageSquareText,
  TrendingDown,
  TrendingUp,
  UsersRound,
} from "lucide-react";
import Link from "next/link";

import { ChainMark } from "@/components/chain-mark";
import { CopyTokenAddress } from "@/components/copy-token-address";
import { EntityAvatar } from "@/components/entity-avatar";
import { LiveProcessingMotion } from "@/components/live-processing-motion";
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

export function MotionCard({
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
  const focusHref = `/hot-motion?focus=${encodeURIComponent(ticker)}`;
  const tokenHref = entityHref(motion.object) ?? `/tokens/${encodeURIComponent(mint)}`;
  const imageUrl = textValue(motion.imageUrl) || textValue(objectValue(motion.object).imageUrl);
  const chainRef = textValue(objectValue(motion.object).chainRef, "solana:mainnet");
  const latestPost = objectValue(motion.latestPost);
  const latestPostUrl = textValue(latestPost.sourceUrl);
  const growth = sourceGrowth(momentum, recentAuthors, previousAuthors);

  return (
    <article className={`${styles.card} ${active ? styles.active : ""}`} data-state={stateLabel(state).toLowerCase()}>
      <Link aria-label={`Open $${ticker} token dossier`} className={styles.cardSurfaceLink} href={tokenHref} />
      <div className={styles.cardBody}>
        <div className={styles.cardTopline}>
          <span>#{String(rank).padStart(2, "0")}</span>
          <Link className={styles.focusControl} href={focusHref}>{active ? "Selected" : "View motion"}</Link>
        </div>
        <div className={styles.identity}>
          <EntityAvatar className={styles.tokenMark} imageUrl={imageUrl} label={ticker.slice(0, 2).toUpperCase()} seed={`token:${mint}`} />
          <div className={styles.identityText}>
            <Link className={styles.tokenTitle} href={tokenHref}><h2>${ticker}</h2></Link>
            <small><SemanticBadge tone="asset"><ChainMark chainRef={chainRef} size={11} />{chainBadgeLabel(chainRef)}</SemanticBadge> <b className={styles.state}>{stateLabel(state)}</b></small>
          </div>
          <div className={styles.signalReadout}>
            <div className={styles.attention}><strong>{formatNumber(attention)}%</strong><span>attention share</span></div>
            <span className={`${styles.change} ${momentum < 0 ? styles.down : ""}`}>
              {momentum < 0 ? <TrendingDown size={14} /> : <TrendingUp size={14} />}
              <strong>{growth.value}</strong>
              <small>{growth.label}</small>
            </span>
          </div>
        </div>
        <LiveProcessingMotion className={styles.activityMotion} motionPreference="on" variant="wave" />
        <div className={styles.cardStats}>
          <span><UsersRound size={13} /><strong>{formatNumber(authors)}</strong> sources</span>
          <span><MessageSquareText size={13} /><strong>{formatNumber(mentions)}</strong> mentions</span>
        </div>
      </div>
      <footer className={styles.cardFooter}>
        <CopyTokenAddress address={mint} className={styles.contractCopy} label={shortMint(mint)} />
        <div className={styles.cardActions} data-columns={Number(Boolean(latestPostUrl)) + 1}>
          {latestPostUrl ? <a href={latestPostUrl} rel="noreferrer" target="_blank">Latest post</a> : null}
          <Link className={styles.tokenAction} href={tokenHref}>Open token</Link>
        </div>
      </footer>
    </article>
  );
}

function stateLabel(state: string) {
  const value = state.toLowerCase();
  if (value.includes("cool")) return "Cooling";
  if (value.includes("hot") || value.includes("surge")) return "Hot";
  if (value.includes("new")) return "New";
  return "Rising";
}

function shortMint(value: string) {
  return value.length > 16 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value || "confirmed mint";
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

function signedPercent(value: number) {
  return `${value >= 0 ? "+" : ""}${formatNumber(value)}%`;
}

function sourceGrowth(momentum: number, recentAuthors: number, previousAuthors: number) {
  if (previousAuthors === 0 && recentAuthors > 0) {
    return {
      label: "new sources",
      value: `+${formatNumber(recentAuthors)}`,
    };
  }
  if (momentum === 0) {
    return { label: "source change", value: "No change" };
  }
  return {
    label: "source change",
    value: signedPercent(momentum),
  };
}
