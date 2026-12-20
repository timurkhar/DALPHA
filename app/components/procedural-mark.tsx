import styles from "./procedural-mark.module.css";

export type NotificationMarkKind =
  | "signal"
  | "convergence"
  | "attention"
  | "state"
  | "outcome"
  | "correction"
  | "story"
  | "social-burst"
  | "wallet-cluster"
  | "onchain"
  | "liquidity"
  | "anomaly"
  | "personal"
  | "narrative"
  | "caller-quality"
  | "lifecycle"
  | "freshness"
  | "confidence"
  | "chain-identity"
  | "post-review"
  | "post-counted"
  | "payout"
  | "payout-address";

type NotificationProceduralMarkProps = {
  kind: NotificationMarkKind;
  live?: boolean;
};

export function NotificationProceduralMark({ kind, live = false }: NotificationProceduralMarkProps) {
  return (
    <svg aria-hidden="true" className={styles.proceduralMark} data-kind={kind} data-live={live ? "true" : "false"} focusable="false" viewBox="0 0 36 36">
      <path className={styles.markFrame} d="M4 11V5h6M26 5h6v6M32 25v6h-6M10 31H4v-6" />
      {markGeometry(kind)}
    </svg>
  );
}

function markGeometry(kind: NotificationMarkKind): React.ReactNode {
  // Personal Reward notifications: a post under review, a counted post, a payout, the payout address.
  if (kind === "post-review") return <>
    <path className={styles.markGuide} d="M8 7h13l6 6v16H8ZM21 7v6h6" />
    <path className={styles.markEcho} d="M12 14h6M12 18h10" />
    <path className={styles.markTrace} d="M13 24l3 3 7-8" />
    <circle className={styles.markNode} cx="23" cy="19" r="1.9" />
  </>;

  if (kind === "post-counted") return <>
    <path className={styles.markGuide} d="M7 8h13v15H7Z" />
    <path className={styles.markEcho} d="M10 12h7M10 16h5M10 20h3" />
    <circle className={styles.markRing} cx="24" cy="23" r="6" />
    <path className={styles.markTrace} d="M24 19.5v7M21.5 21.5h4a1.5 1.5 0 0 1 0 3h-3" />
    <circle className={styles.markNode} cx="24" cy="23" r="1.2" />
  </>;

  if (kind === "payout") return <>
    <path className={styles.markGuide} d="M8 26c3-9 9-14 20-15" />
    <path className={styles.markEcho} d="M8 30h20" />
    <path className={styles.markTrace} d="M23 7l5 4-5 4M8 26c3-9 9-14 20-15" />
    <circle className={styles.markRing} cx="8" cy="26" r="2.2" />
    <circle className={styles.markNode} cx="28" cy="11" r="2.2" />
  </>;

  if (kind === "payout-address") return <>
    <path className={styles.markGuide} d="M7 11h19v17H7ZM7 11l4-4h12l3 4" />
    <path className={styles.markEcho} d="M10 15h8" />
    <path className={styles.markTrace} d="M20 18h9v6h-9Z" />
    <circle className={styles.markNode} cx="24" cy="21" r="1.7" />
  </>;

  if (kind === "narrative") return <>
    <path className={styles.markGuide} d="M6 26c5 0 7-3 9-8s5-8 15-8M15 18c4 0 7 2 10 7M15 18c-3-4-5-7-9-8" />
    <circle className={styles.markRing} cx="6" cy="26" r="2" /><circle className={styles.markNodeSoft} cx="6" cy="10" r="1.8" />
    <circle className={styles.markNodeSoft} cx="25" cy="25" r="1.8" /><circle className={styles.markNode} cx="30" cy="10" r="2.2" />
  </>;

  if (kind === "caller-quality") return <>
    <path className={styles.markGuide} d="M7 27h22M9 23l5-4 4 2 8-10M9 16l5-2 4 1 6-5" />
    <path className={styles.markEcho} d="M9 10h7M9 13h4M20 26v-5M26 26V11" />
    <circle className={styles.markNodeSoft} cx="18" cy="21" r="1.8" /><circle className={styles.markNode} cx="26" cy="10" r="2.2" />
  </>;

  if (kind === "lifecycle") return <>
    <path className={styles.markGuide} d="M7 25V11M7 25h22M8 24c5 0 6-11 11-11 4 0 4 8 10 8" />
    <path className={styles.markEcho} d="M13 9v18M20 9v18M27 9v18" />
    <circle className={styles.markRing} cx="8" cy="24" r="2" /><circle className={styles.markNodeSoft} cx="19" cy="13" r="2" />
    <circle className={styles.markNode} cx="29" cy="21" r="2.2" />
  </>;

  if (kind === "freshness") return <>
    <circle className={styles.markGuide} cx="18" cy="18" r="11" />
    <path className={styles.markEcho} d="M18 7v4M29 18h-4M18 29v-4M7 18h4" />
    <path className={styles.markTrace} d="M18 18V11M18 18l6 3" />
    <circle className={styles.markNode} cx="18" cy="18" r="2" />
  </>;

  if (kind === "confidence") return <>
    <path className={styles.markGuide} d="M7 9c6 0 8 4 11 9 3-5 5-9 11-9M7 27c6 0 8-4 11-9 3 5 5 9 11 9" />
    <path className={styles.markEcho} d="M10 13c4 0 5 2 8 5 3-3 4-5 8-5M10 23c4 0 5-2 8-5 3 3 4 5 8 5" />
    <circle className={styles.markNode} cx="18" cy="18" r="2.2" />
  </>;

  if (kind === "chain-identity") return <>
    <path className={styles.markGuide} d="m18 5 10 6v14l-10 6-10-6V11ZM8 11l10 6 10-6M18 17v14" />
    <path className={styles.markEcho} d="m12 12 6-3 6 3-6 4ZM12 23l6-3 6 3-6 4Z" />
    <circle className={styles.markNode} cx="18" cy="17" r="1.8" />
  </>;

  if (kind === "social-burst") return <>
    <circle className={styles.markRing} cx="18" cy="18" r="3" />
    <path className={styles.markGuide} d="M18 11V6M18 30v-5M11 18H6M30 18h-5M13 13 9 9M27 27l-4-4M23 13l4-4M9 27l4-4" />
    <path className={styles.markEcho} d="M10 24c-4-5-3-12 2-16M26 12c4 5 3 12-2 16" />
    <circle className={styles.markNode} cx="18" cy="18" r="1.8" />
  </>;

  if (kind === "wallet-cluster") return <>
    <path className={styles.markGuide} d="M8 10l8 6 10-7M8 10l2 16 10 2 6-19M16 16l4 12M16 16l10-7" />
    <circle className={styles.markRing} cx="8" cy="10" r="2.1" /><circle className={styles.markRing} cx="10" cy="26" r="2.1" />
    <circle className={styles.markNodeSoft} cx="16" cy="16" r="2" /><circle className={styles.markNode} cx="26" cy="9" r="2.3" />
  </>;

  if (kind === "onchain") return <>
    <path className={styles.markGuide} d="m10 8 8-4 8 4v8l-8 4-8-4ZM10 20l8-4 8 4v8l-8 4-8-4Z" />
    <path className={styles.markTrace} d="M18 12v12M13 14.5l5 2.5 5-2.5M13 21.5l5 2.5 5-2.5" />
    <circle className={styles.markNode} cx="18" cy="24" r="1.8" />
  </>;

  if (kind === "liquidity") return <>
    <path className={styles.markGuide} d="M7 26c4-8 7-12 11-19 4 7 7 11 11 19M7 26h22" />
    <path className={styles.markEcho} d="M10 24c5-3 11-3 16 0M12 20c4-2 8-2 12 0" />
    <path className={styles.markTrace} d="M9 26c4-2 6-6 9-11 3 5 5 9 9 11" />
    <circle className={styles.markNode} cx="18" cy="15" r="2" />
  </>;

  if (kind === "anomaly") return <>
    <path className={styles.markGuide} d="M6 18c4-7 8-10 12-10s8 3 12 10c-4 7-8 10-12 10S10 25 6 18Z" />
    <path className={styles.markEcho} d="M9 18h5l2-5 4 10 2-5h5" />
    <circle className={styles.markRing} cx="18" cy="18" r="5" /><circle className={styles.markNode} cx="18" cy="18" r="1.7" />
  </>;

  if (kind === "personal") return <>
    <circle className={styles.markRing} cx="18" cy="13" r="4" />
    <path className={styles.markGuide} d="M9 29c1-6 4-9 9-9s8 3 9 9M6 18h4M26 18h4" />
    <path className={styles.markTrace} d="M11 27c2-3 4-4 7-4s5 1 7 4" />
    <circle className={styles.markNode} cx="27" cy="18" r="2" />
  </>;

  if (kind === "convergence") return <>
    <path className={styles.markGuide} d="M7 8v4c0 4 3 6 7 6h10M7 28v-4c0-4 3-6 7-6M11 12c1 2 3 3 6 3h5" />
    <circle className={styles.markRing} cx="7" cy="8" r="2.2" /><circle className={styles.markRing} cx="7" cy="28" r="2.2" />
    <circle className={styles.markNodeSoft} cx="11" cy="12" r="1.5" /><circle className={styles.markNode} cx="25.5" cy="18" r="2.3" />
  </>;

  if (kind === "attention") return <>
    <path className={styles.markGuide} d="M7 27h22M8 25l6-6 5 2 9-11" />
    <path className={styles.markTrace} d="M8 28c5-1 8-4 11-7 3-3 5-7 9-11" /><path className={styles.markEcho} d="M11 28c5-2 8-5 11-9 2-3 4-6 7-8" />
    <circle className={styles.markNode} cx="28" cy="10" r="2.2" />
  </>;

  if (kind === "state") return <>
    <path className={styles.markGuide} d="M7 23h7l4-10 4 10h7" /><path className={styles.markTrace} d="M7 25h8l3-7 3 7h8" />
    <path className={styles.markEcho} d="M10 10h16" /><circle className={styles.markNode} cx="18" cy="13" r="2.2" />
  </>;

  if (kind === "outcome") return <>
    <path className={styles.markGuide} d="M7 27V9M7 27h22" /><path className={styles.markTrace} d="M8 25l8-7 5 3 8-12" />
    <path className={styles.markEcho} d="M16 18v9M29 9v18" /><circle className={styles.markRing} cx="8" cy="25" r="2" />
    <circle className={styles.markNodeSoft} cx="16" cy="18" r="2" /><circle className={styles.markNode} cx="29" cy="9" r="2.2" />
  </>;

  if (kind === "correction") return <>
    <path className={styles.markGuide} d="M7 11c5-5 14-5 19 0M29 14l-3-3 1-4M29 25c-5 5-14 5-19 0M7 22l3 3-1 4" />
    <path className={styles.markTrace} d="M10 18h5l2-5 3 10 2-5h4" /><path className={styles.markBreak} d="M17 18h3" />
  </>;

  if (kind === "story") return <>
    <path className={styles.markGuide} d="M8 23l7-11 6 8 7-10M8 23l13-3 7-10M15 12l13-2" />
    <circle className={styles.markRing} cx="8" cy="23" r="2.1" /><circle className={styles.markNodeSoft} cx="15" cy="12" r="1.8" />
    <circle className={styles.markNodeSoft} cx="21" cy="20" r="1.8" /><circle className={styles.markNode} cx="28" cy="10" r="2.3" />
  </>;

  return <>
    <path className={styles.markGuide} d="M6 19h5l2-7 4 14 4-10 3 3h6" /><path className={styles.markTrace} d="M6 19h5l2-7 4 14 4-10 3 3h6" />
    <circle className={styles.markRing} cx="6" cy="19" r="2" /><circle className={styles.markNode} cx="30" cy="19" r="2.2" />
  </>;
}
