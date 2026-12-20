export type IntelligenceNodeType = "narrative" | "ticker" | "token" | "account" | "wallet" | "movement";

export type IntelligenceGraphNode = {
  connectionCount?: number;
  confidence: number;
  detail: string;
  displayName?: string | null;
  episodeCount?: number;
  href?: string | null;
  id: string;
  imageUrl?: string | null;
  label: string;
  sourceCount?: number;
  subjectCount?: number;
  type: IntelligenceNodeType;
  val: number;
  window: string;
};

export type IntelligenceGraphLink = {
  episodes?: number;
  id: string;
  relation: string;
  source: string;
  state?: string;
  strength: number;
  target: string;
};

export const INTELLIGENCE_GRAPH_NODES: IntelligenceGraphNode[] = [
  { id: "narrative:ai-agents", type: "narrative", label: "AI agent rotation", detail: "Accounts, tokens and flows converging around autonomous agent infrastructure.", confidence: 0.86, val: 16, window: "6h" },
  { id: "narrative:launchpads", type: "narrative", label: "Launchpad rotation", detail: "Attention moving between launch venues and newly resolved token cohorts.", confidence: 0.78, val: 13, window: "24h" },
  { id: "narrative:creator-economy", type: "narrative", label: "Creator fee meta", detail: "Creator-fee claims supported by project and contract evidence.", confidence: 0.73, val: 11, window: "24h" },
  { id: "token:nova", type: "token", label: "$NOVA", displayName: "Nova", href: "/tokens/nova", imageUrl: "/dalpha-mark.svg", detail: "Exact Solana asset resolved from three independent source mentions.", confidence: 0.91, val: 11, window: "2h" },
  { id: "token:nova-alt", type: "token", label: "7fKa…nova", displayName: "Nova alternate contract", href: "/tokens/7fKaNova", detail: "A distinct exact contract sharing the same public ticker identity.", confidence: 0.71, val: 7, window: "12h" },
  { id: "ticker:nova", type: "ticker", label: "$NOVA", href: "/ticker/NOVA", detail: "Ticker identity hub connecting accounts with distinct exact token contracts.", confidence: 0.89, val: 12, window: "2h" },
  { id: "token:arc", type: "token", label: "$ARC", detail: "Token call connected to an AI infrastructure project and measured wallet flow.", confidence: 0.84, val: 10, window: "6h" },
  { id: "token:relay", type: "token", label: "$RELAY", detail: "Launchpad cohort token with growing cross-account attention.", confidence: 0.76, val: 8, window: "12h" },
  { id: "token:forge", type: "token", label: "$FORGE", detail: "Creator tooling token with verified project identity.", confidence: 0.72, val: 8, window: "24h" },
  { id: "token:mesh", type: "token", label: "$MESH", detail: "Secondary confirmation inside the AI agent narrative.", confidence: 0.68, val: 7, window: "24h" },
  { id: "account:signal-labs", type: "account", label: "@signal_labs", displayName: "Signal Labs", href: "/accounts/signal_labs", detail: "Research account with an early exact-contract call in this snapshot.", confidence: 0.88, val: 8, window: "2h", imageUrl: "/dalpha-mark.svg" },
  { id: "account:chain-watch", type: "account", label: "@chain_watch", detail: "On-chain observer confirming wallet concentration and follow-through.", confidence: 0.82, val: 7, window: "4h", imageUrl: "/icon.svg" },
  { id: "account:trenches", type: "account", label: "@trenches_io", detail: "Independent social confirmation across two emerging token clusters.", confidence: 0.79, val: 7, window: "6h" },
  { id: "account:founder-notes", type: "account", label: "@founder_notes", detail: "Project-side source linked to creator-fee documentation.", confidence: 0.75, val: 6, window: "18h" },
  { id: "account:launch-radar", type: "account", label: "@launch_radar", detail: "Launchpad researcher contributing cohort and timing evidence.", confidence: 0.74, val: 6, window: "8h" },
  { id: "account:market-wire", type: "account", label: "@market_wire", detail: "Later market confirmation; not counted as an independent first call.", confidence: 0.65, val: 5, window: "12h" },
  { id: "wallet:alpha", type: "wallet", label: "7xQe…9F2a", detail: "Labeled smart-money wallet observed before the attention expansion.", confidence: 0.83, val: 7, window: "90m" },
  { id: "wallet:beta", type: "wallet", label: "4LmP…2Kt7", detail: "Recurring wallet linked to two resolved AI-agent assets.", confidence: 0.77, val: 6, window: "4h" },
  { id: "wallet:creator", type: "wallet", label: "9Cr8…v31M", detail: "Creator-side wallet connected through reviewed public evidence.", confidence: 0.71, val: 6, window: "20h" },
  { id: "wallet:cluster", type: "wallet", label: "5WaN…8dK4", detail: "Cluster member showing synchronized entry timing.", confidence: 0.69, val: 5, window: "6h" },
  { id: "wallet:exit", type: "wallet", label: "2PsV…1Qe6", detail: "Observed distribution wallet; relationship remains time-bounded.", confidence: 0.66, val: 5, window: "12h" },
  { id: "movement:nova-inflow", type: "movement", label: "+$184K inflow", detail: "Aggregated net inflow after identity and duplicate-wallet normalization.", confidence: 0.87, val: 9, window: "2h" },
  { id: "movement:arc-accumulation", type: "movement", label: "11-wallet accumulation", detail: "Bounded accumulation cohort associated with the selected narrative.", confidence: 0.81, val: 8, window: "6h" },
  { id: "movement:launch-rotation", type: "movement", label: "Volume rotation", detail: "Relative volume moved toward the newer launchpad cohort.", confidence: 0.74, val: 7, window: "12h" },
  { id: "movement:creator-distribution", type: "movement", label: "Creator distribution", detail: "Contract-linked fee destination observed in public chain evidence.", confidence: 0.72, val: 6, window: "24h" },
  { id: "movement:relay-cooling", type: "movement", label: "Attention cooling", detail: "Social acceleration slowed while market confirmation stayed incomplete.", confidence: 0.67, val: 5, window: "24h" },
];

export const INTELLIGENCE_GRAPH_LINKS: IntelligenceGraphLink[] = [
  { id: "l01", source: "account:signal-labs", target: "token:nova", relation: "called", strength: 0.92 },
  { id: "l01a", source: "account:signal-labs", target: "ticker:nova", relation: "mentioned", strength: 0.89 },
  { id: "l01b", source: "token:nova", target: "ticker:nova", relation: "shares ticker", strength: 0.72 },
  { id: "l01c", source: "token:nova-alt", target: "ticker:nova", relation: "shares ticker", strength: 0.72 },
  { id: "l02", source: "account:chain-watch", target: "token:nova", relation: "confirmed", strength: 0.84 },
  { id: "l03", source: "token:nova", target: "narrative:ai-agents", relation: "belongs to", strength: 0.9 },
  { id: "l04", source: "wallet:alpha", target: "token:nova", relation: "accumulated", strength: 0.86 },
  { id: "l05", source: "wallet:cluster", target: "token:nova", relation: "accumulated", strength: 0.72 },
  { id: "l06", source: "movement:nova-inflow", target: "token:nova", relation: "supports", strength: 0.89 },
  { id: "l07", source: "account:trenches", target: "token:arc", relation: "called", strength: 0.83 },
  { id: "l08", source: "account:signal-labs", target: "token:arc", relation: "mentioned", strength: 0.68 },
  { id: "l09", source: "token:arc", target: "narrative:ai-agents", relation: "belongs to", strength: 0.88 },
  { id: "l10", source: "wallet:beta", target: "token:arc", relation: "accumulated", strength: 0.79 },
  { id: "l11", source: "movement:arc-accumulation", target: "token:arc", relation: "supports", strength: 0.85 },
  { id: "l12", source: "token:mesh", target: "narrative:ai-agents", relation: "belongs to", strength: 0.73 },
  { id: "l13", source: "account:market-wire", target: "token:mesh", relation: "confirmed later", strength: 0.62 },
  { id: "l14", source: "wallet:beta", target: "token:mesh", relation: "held", strength: 0.7 },
  { id: "l15", source: "account:launch-radar", target: "token:relay", relation: "called", strength: 0.82 },
  { id: "l16", source: "account:trenches", target: "token:relay", relation: "confirmed", strength: 0.7 },
  { id: "l17", source: "token:relay", target: "narrative:launchpads", relation: "belongs to", strength: 0.84 },
  { id: "l18", source: "movement:launch-rotation", target: "narrative:launchpads", relation: "supports", strength: 0.78 },
  { id: "l19", source: "movement:relay-cooling", target: "token:relay", relation: "contradicts", strength: 0.69 },
  { id: "l20", source: "wallet:exit", target: "token:relay", relation: "distributed", strength: 0.67 },
  { id: "l21", source: "account:founder-notes", target: "token:forge", relation: "documented", strength: 0.78 },
  { id: "l22", source: "token:forge", target: "narrative:creator-economy", relation: "belongs to", strength: 0.82 },
  { id: "l23", source: "wallet:creator", target: "token:forge", relation: "created", strength: 0.75 },
  { id: "l24", source: "movement:creator-distribution", target: "wallet:creator", relation: "resolved to", strength: 0.8 },
  { id: "l25", source: "movement:creator-distribution", target: "narrative:creator-economy", relation: "supports", strength: 0.74 },
  { id: "l26", source: "account:market-wire", target: "narrative:launchpads", relation: "mentioned", strength: 0.58 },
  { id: "l27", source: "account:chain-watch", target: "wallet:alpha", relation: "labeled", strength: 0.79 },
  { id: "l28", source: "account:chain-watch", target: "wallet:beta", relation: "labeled", strength: 0.74 },
  { id: "l29", source: "wallet:alpha", target: "movement:nova-inflow", relation: "contributed", strength: 0.76 },
  { id: "l30", source: "wallet:cluster", target: "movement:arc-accumulation", relation: "contributed", strength: 0.71 },
  { id: "l31", source: "account:launch-radar", target: "narrative:launchpads", relation: "tracks", strength: 0.77 },
  { id: "l32", source: "account:founder-notes", target: "narrative:creator-economy", relation: "originated", strength: 0.73 },
  { id: "l33", source: "narrative:ai-agents", target: "narrative:launchpads", relation: "overlaps", strength: 0.57 },
  { id: "l34", source: "narrative:ai-agents", target: "narrative:creator-economy", relation: "overlaps", strength: 0.52 },
];
