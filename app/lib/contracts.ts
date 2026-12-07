export type JsonObject = Record<string, unknown>;

export type PublicCollection = {
  contract: string;
  schemaVersion: 1 | 2 | 3;
  availability: string;
  state?: JsonObject;
  journal?: JsonObject;
  pagination?: JsonObject;
  stats?: JsonObject;
  publishedStudies?: JsonObject[];
  evidenceDossiers?: JsonObject[];
  evidenceState?: JsonObject;
  generatedAt?: string | number | null;
  dataAsOf?: string | number | null;
  items: JsonObject[];
  sources?: JsonObject[];
};

export type PublicTokenChartFlowPoint = {
  bucketSeq: number;
  time: number;
  bucketStart?: number | null;
  bucketEnd?: number | null;
  revision?: number | null;
  sequence?: number | null;
  status?: string | null;
  cellHash?: string | null;
  source: string | null;
  fidelity: "first_party_aggregate" | "provider_ohlcv" | "execution_flow_cell" | null;
  resolutionSec: number | null;
  quoteCurrency: "SOL" | "USD";
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  buySol: number;
  sellSol: number;
  grossSol: number;
  netSol: number;
  eventCount: number;
  uniqueWalletCount?: number;
  liveObserved?: boolean;
  r2Reconciled?: boolean;
};

export type PublicTokenChartContextPoint = {
  time: number;
  systemRank: number | null;
  rankStatus: string | null;
  opportunityRank: number | null;
  selectionLane: string | null;
  holderScore: number | null;
  holderCount: number | null;
  tradingHolderCount: number | null;
  top10Percent: number | null;
  holderCoverage: number | null;
  holderStatus: string | null;
};

export type PublicTokenSocialMarker = {
  key: string;
  time: number;
  handle: string;
  role: string;
  summary: string;
  sourceUrl: string | null;
  calledMarketCapSol: number | null;
  calledMarketCapUsd: number | null;
};

export function objectValue(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject
    : {};
}

export function arrayValue(value: unknown): JsonObject[] {
  return Array.isArray(value)
    ? value.filter((item): item is JsonObject => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
}

export function chartFlowPoints(value: unknown): PublicTokenChartFlowPoint[] {
  return arrayValue(value).map((point) => {
    const time = timestampMs(point.time);
    const resolutionSec = numberValue(point.resolutionSec);
    return {
      bucketSeq: numberValue(point.bucketSeq) ?? 0,
      time,
      bucketStart: timestampMs(point.bucketStart) || (
        time && resolutionSec ? Math.max(0, time - resolutionSec * 1_000) : null
      ),
      bucketEnd: timestampMs(point.bucketEnd) || time || null,
      revision: numberValue(point.revision),
      sequence: numberValue(point.sequence),
      status: textValue(point.status) || null,
      cellHash: textValue(point.cellHash ?? point.hash) || null,
      source: textValue(point.source) || null,
      fidelity: chartFidelity(point.fidelity),
      resolutionSec,
      quoteCurrency: textValue(point.quoteCurrency) === "USD" ? "USD" : "SOL",
      open: numberValue(point.open),
      high: numberValue(point.high),
      low: numberValue(point.low),
      close: numberValue(point.close),
      buySol: numberValue(point.buySol) ?? 0,
      sellSol: numberValue(point.sellSol) ?? 0,
      grossSol: numberValue(point.grossSol) ?? 0,
      netSol: numberValue(point.netSol) ?? 0,
      eventCount: numberValue(point.eventCount) ?? 0,
      uniqueWalletCount: numberValue(point.uniqueWalletCount) ?? 0,
      liveObserved: point.liveObserved === true,
      r2Reconciled: point.r2Reconciled === true,
    };
  });
}

export function chartContextPoints(value: unknown): PublicTokenChartContextPoint[] {
  return arrayValue(value).map((point) => ({
    time: timestampMs(point.time),
    systemRank: numberValue(point.systemRank),
    rankStatus: textValue(point.rankStatus) || null,
    opportunityRank: numberValue(point.opportunityRank),
    selectionLane: textValue(point.selectionLane) || null,
    holderScore: numberValue(point.holderScore),
    holderCount: numberValue(point.holderCount),
    tradingHolderCount: numberValue(point.tradingHolderCount),
    top10Percent: numberValue(point.top10Percent),
    holderCoverage: numberValue(point.holderCoverage),
    holderStatus: textValue(point.holderStatus) || null,
  }));
}

export function tokenSocialMarkers(value: unknown): PublicTokenSocialMarker[] {
  return arrayValue(value).map((marker, index) => ({
    key: textValue(marker.key) || `social-${index}`,
    time: timestampMs(marker.eventAt ?? marker.time),
    handle: textValue(marker.handle, "source"),
    role: textValue(marker.role, "social signal"),
    summary: textValue(marker.summary),
    sourceUrl: textValue(marker.sourceUrl) || null,
    calledMarketCapSol: numberValue(marker.calledMarketCapSol),
    calledMarketCapUsd: numberValue(marker.calledMarketCapUsd),
  })).filter((marker) => marker.time > 0);
}

export function textValue(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

export function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function chartFidelity(value: unknown): PublicTokenChartFlowPoint["fidelity"] {
  const parsed = textValue(value);
  return parsed === "first_party_aggregate"
    || parsed === "provider_ohlcv"
    || parsed === "execution_flow_cell"
    ? parsed
    : null;
}

function timestampMs(value: unknown): number {
  const parsed = numberValue(value) ?? Date.parse(textValue(value));
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return parsed < 1_000_000_000_000 ? parsed * 1_000 : parsed;
}

export function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Unavailable";
  if (typeof value === "number") return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

export function entityHref(entity: unknown): string | null {
  const row = objectValue(entity);
  const kind = textValue(row.kind);
  const key = textValue(row.key);
  const exactMint = textValue(row.mint) || textValue(row.address);
  if (exactMint && (kind === "ticker" || kind === "asset" || kind === "token")) {
    return `/tokens/${encodeURIComponent(exactMint)}`;
  }
  if (!key) return null;
  if (kind === "account") return `/accounts/${encodeURIComponent(key.replace(/^@/, ""))}`;
  if (kind === "ticker") return `/ticker/${encodeURIComponent(key.replace(/^\$/, ""))}`;
  if (kind === "narrative") return `/narratives/${encodeURIComponent(key)}`;
  if (kind === "asset" || kind === "token") {
    const mint = key.includes(":") ? key.split(":").at(-1) ?? key : key;
    return `/tokens/${encodeURIComponent(mint)}`;
  }
  return null;
}
