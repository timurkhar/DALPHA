import {
  numberValue,
  objectValue,
  textValue,
  type PublicTokenChartFlowPoint,
} from "@/lib/contracts";

export const PUBLIC_MARKET_CANDLE_STREAM_CONTRACT = "public_market_candle_stream_v2";
export const MARKET_CANDLE_CONTRACT = "market_candle_3s_v2";

export type PublicMarketCandleStreamReady = {
  contract: typeof PUBLIC_MARKET_CANDLE_STREAM_CONTRACT;
  mint: string;
  sequence: number;
  bucketSizeMs: 3000;
};

export type PublicMarketCandleV2 = {
  contract: typeof MARKET_CANDLE_CONTRACT;
  mint: string;
  bucketStart: number;
  bucketEnd: number;
  revision: number;
  sequence: number;
  status: "open" | "closed" | "revised";
  hash: string;
  open: number;
  high: number;
  low: number;
  close: number;
  buySol: number;
  sellSol: number;
  tradeCount: number;
  uniqueWalletCount: number;
  liveObserved: boolean;
  r2Reconciled: boolean;
};

export function parseMarketStreamReady(
  value: unknown,
  expectedMint: string,
): PublicMarketCandleStreamReady | null {
  const row = objectValue(value);
  const sequence = nonNegativeInteger(row.sequence);
  if (
    row.contract !== PUBLIC_MARKET_CANDLE_STREAM_CONTRACT
    || row.mint !== expectedMint
    || row.bucketSizeMs !== 3_000
    || sequence === null
  ) return null;
  return {
    contract: PUBLIC_MARKET_CANDLE_STREAM_CONTRACT,
    mint: expectedMint,
    sequence,
    bucketSizeMs: 3_000,
  };
}

export function parseMarketCandle(
  value: unknown,
  expectedMint: string,
): PublicMarketCandleV2 | null {
  const row = objectValue(value);
  const bucketStart = nonNegativeInteger(row.bucketStart);
  const bucketEnd = nonNegativeInteger(row.bucketEnd);
  const revision = nonNegativeInteger(row.revision);
  const sequence = nonNegativeInteger(row.sequence);
  const status = textValue(row.status);
  const open = finiteNonNegative(row.open);
  const high = finiteNonNegative(row.high);
  const low = finiteNonNegative(row.low);
  const close = finiteNonNegative(row.close);
  const buySol = finiteNonNegative(row.buySol);
  const sellSol = finiteNonNegative(row.sellSol);
  const tradeCount = nonNegativeInteger(row.tradeCount);
  const uniqueWalletCount = nonNegativeInteger(row.uniqueWalletCount);
  const hash = textValue(row.hash);
  if (
    row.contract !== MARKET_CANDLE_CONTRACT
    || row.mint !== expectedMint
    || bucketStart === null
    || bucketEnd !== bucketStart + 3_000
    || revision === null
    || sequence === null
    || !["open", "closed", "revised"].includes(status)
    || !hash
    || open === null
    || high === null
    || low === null
    || close === null
    || buySol === null
    || sellSol === null
    || tradeCount === null
    || uniqueWalletCount === null
    || typeof row.liveObserved !== "boolean"
    || typeof row.r2Reconciled !== "boolean"
  ) return null;
  return {
    contract: MARKET_CANDLE_CONTRACT,
    mint: expectedMint,
    bucketStart,
    bucketEnd,
    revision,
    sequence,
    status: status as PublicMarketCandleV2["status"],
    hash,
    open,
    high,
    low,
    close,
    buySol,
    sellSol,
    tradeCount,
    uniqueWalletCount,
    liveObserved: row.liveObserved,
    r2Reconciled: row.r2Reconciled,
  };
}

export function marketCandleToFlowPoint(
  candle: PublicMarketCandleV2,
): PublicTokenChartFlowPoint {
  return {
    bucketSeq: Math.floor(candle.bucketStart / 3_000),
    time: candle.bucketEnd,
    bucketStart: candle.bucketStart,
    bucketEnd: candle.bucketEnd,
    revision: candle.revision,
    sequence: candle.sequence,
    status: candle.status,
    cellHash: candle.hash,
    source: "pf-volume-check:market_candles_3s_v2",
    fidelity: "first_party_aggregate",
    resolutionSec: 3,
    quoteCurrency: "SOL",
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    buySol: candle.buySol,
    sellSol: candle.sellSol,
    grossSol: candle.buySol + candle.sellSol,
    netSol: candle.buySol - candle.sellSol,
    eventCount: candle.tradeCount,
    uniqueWalletCount: candle.uniqueWalletCount,
    liveObserved: candle.liveObserved,
    r2Reconciled: candle.r2Reconciled,
  };
}

export function upsertMarketCandle(
  flow: PublicTokenChartFlowPoint[],
  candle: PublicMarketCandleV2,
  maxPoints = 2_000,
): PublicTokenChartFlowPoint[] {
  const current = new Map<number, PublicTokenChartFlowPoint>();
  for (const point of flow) {
    const key = pointBucketStart(point);
    if (key !== null) current.set(key, point);
  }
  const existing = current.get(candle.bucketStart);
  if ((existing?.sequence ?? -1) >= candle.sequence) return flow;
  current.set(candle.bucketStart, marketCandleToFlowPoint(candle));
  return [...current.values()]
    .sort((left, right) => left.time - right.time)
    .slice(-Math.max(1, maxPoints));
}

function pointBucketStart(point: PublicTokenChartFlowPoint): number | null {
  const explicit = numberValue(point.bucketStart);
  if (explicit !== null) return explicit;
  const resolutionMs = (numberValue(point.resolutionSec) ?? 3) * 1_000;
  return point.time > 0 ? Math.max(0, point.time - resolutionMs) : null;
}

function nonNegativeInteger(value: unknown): number | null {
  const parsed = numberValue(value);
  return parsed !== null && parsed >= 0 && Number.isInteger(parsed) ? parsed : null;
}

function finiteNonNegative(value: unknown): number | null {
  const parsed = numberValue(value);
  return parsed !== null && parsed >= 0 ? parsed : null;
}
