export type PublicTokenBoardRow = {
  rank: number | null;
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  websiteUrl: string | null;
  xUrl: string | null;
  telegramUrl: string | null;
  metadataSource: string | null;
  ageSec: number | null;
  originAt: number | null;
  originSource: string | null;
  marketCapUsd: number | null;
  marketCapSol: number | null;
  volume3sSol: number | null;
  volume15sSol: number | null;
  trades15s: number | null;
  buyPercent: number | null;
  growth: number | null;
  series: number[];
  systemRank: number | null;
  rankStatus: string | null;
  rankHolderScore: number | null;
  holderStatus: string;
  holderHealthStatus: string | null;
  holderRiskLevel: string | null;
  holderScore: number | null;
  holderCount: number | null;
  tradingHolderCount: number | null;
  top10Percent: number | null;
  holderQualityCoverage: number | null;
  holderQualityWeighted: number | null;
  smartWallets: number | null;
  devWallets: number | null;
  holderSource: string | null;
  holderAvailableAt: number | null;
  holderRevision: string;
  farmState: string | null;
  farmerRiskScore: number | null;
  pvpState: string;
  pvpGroupSize: number | null;
  pvpGroupTone: number | null;
  dataAsOf: number | null;
  rowRevision: string;
};

export type PublicTokenBoardView = {
  contract: "public_token_board_view_v2";
  schemaVersion: 2;
  available: true;
  freshness: "live";
  reason: "ok";
  sequence: number;
  generatedAt: number;
  fetchedAt: number;
  producerUpdatedAt: number;
  producerStatus: string | null;
  source: string;
  tracked: number | null;
  producer: {
    status: string | null;
    running: boolean;
    runtimeProfile: string | null;
    tracked: number | null;
  };
  coverage: {
    rows: number;
    holdersReady: number;
    holdersMissing: number;
    pvpReady: number;
  };
  holderSources: string[];
  rankMode: string;
  rows: PublicTokenBoardRow[];
};

export type PublicTokenBoardRowPatch = {
  mint: string;
} & Partial<Omit<PublicTokenBoardRow, "mint">>;

export type PublicTokenBoardEvent =
  | {
      contract: "public_token_board_event_v2";
      schemaVersion: 2;
      kind: "snapshot";
      sequence: number;
      baseSequence: null;
      emittedAt: number;
      board: PublicTokenBoardView;
    }
  | {
      contract: "public_token_board_event_v2";
      schemaVersion: 2;
      kind: "delta";
      sequence: number;
      baseSequence: number;
      emittedAt: number;
      meta: Omit<PublicTokenBoardView, "rows">;
      upserts: PublicTokenBoardRow[];
      patches: PublicTokenBoardRowPatch[];
      removed: string[];
      order: string[] | null;
    }
  | {
      contract: "public_token_board_event_v2";
      schemaVersion: 2;
      kind: "heartbeat";
      sequence: number | null;
      emittedAt: number;
    };

export function parseTokenBoardEvent(value: unknown): PublicTokenBoardEvent | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const event = value as Record<string, unknown>;
  if (
    event.contract !== "public_token_board_event_v2"
    || event.schemaVersion !== 2
    || !["snapshot", "delta", "heartbeat"].includes(String(event.kind))
  ) {
    return null;
  }
  if (event.kind === "heartbeat") {
    return typeof event.emittedAt === "number" && Number.isFinite(event.emittedAt)
      ? event as PublicTokenBoardEvent
      : null;
  }
  if (
    !Number.isInteger(event.sequence)
    || typeof event.emittedAt !== "number"
    || !Number.isFinite(event.emittedAt)
  ) {
    return null;
  }
  if (event.kind === "snapshot") {
    return isTokenBoardView(event.board) ? event as PublicTokenBoardEvent : null;
  }
  if (
    !Number.isInteger(event.baseSequence)
    || !event.meta
    || typeof event.meta !== "object"
    || !Array.isArray(event.upserts)
    || !Array.isArray(event.removed)
    || !(event.order === null || Array.isArray(event.order))
  ) {
    return null;
  }
  // Full-row v2 deltas emitted during a rolling upgrade have no `patches`.
  event.patches ??= [];
  if (!Array.isArray(event.patches)) return null;
  if (
    !(event.patches as unknown[]).every((patch) => (
      Boolean(patch)
      && typeof patch === "object"
      && !Array.isArray(patch)
      && typeof (patch as Record<string, unknown>).mint === "string"
    ))
  ) {
    return null;
  }
  return event as PublicTokenBoardEvent;
}

function isTokenBoardView(value: unknown): value is PublicTokenBoardView {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const board = value as Partial<PublicTokenBoardView>;
  return board.contract === "public_token_board_view_v2"
    && board.schemaVersion === 2
    && Number.isInteger(board.sequence)
    && Number.isFinite(board.generatedAt)
    && Array.isArray(board.rows)
    && board.rows.length <= 60;
}

export function applyTokenBoardEvent(
  current: PublicTokenBoardView | null,
  event: PublicTokenBoardEvent,
): PublicTokenBoardView | null {
  if (event.kind === "heartbeat") return current;
  if (event.kind === "snapshot") {
    return event.board.contract === "public_token_board_view_v2" ? event.board : null;
  }
  if (!current || event.baseSequence !== current.sequence) return null;
  const rows = new Map(current.rows.map((row) => [row.mint, row]));
  for (const mint of event.removed) rows.delete(mint);
  for (const row of event.upserts) rows.set(row.mint, row);
  for (const patch of event.patches) {
    const row = rows.get(patch.mint);
    if (!row) return null;
    rows.set(patch.mint, { ...row, ...patch, mint: patch.mint });
  }
  const order = event.order ?? [
    ...current.rows.map((row) => row.mint).filter((mint) => rows.has(mint)),
    ...event.upserts.map((row) => row.mint),
  ];
  const nextRows = order.flatMap((mint) => {
    const row = rows.get(mint);
    if (!row) return [];
    rows.delete(mint);
    return [row];
  });
  nextRows.push(...[...rows.values()].sort((left, right) => left.mint.localeCompare(right.mint)));
  return {
    ...event.meta,
    contract: "public_token_board_view_v2",
    schemaVersion: 2,
    sequence: event.sequence,
    rows: nextRows.slice(0, 60),
  };
}
