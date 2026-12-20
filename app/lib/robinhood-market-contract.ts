export type RobinhoodTokenBoardRow = {
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  launcher_id: string | null;
  creator_address: string | null;
  launched_at: string | null;
  price_quote: string | null;
  quote_address: string | null;
  last_trade_at: string | null;
  volume_quote_24h: string;
  trades_24h: string | number;
};

export type RobinhoodTokenBoard = {
  contract: "robinhood_token_board_v1";
  schemaVersion: 1;
  chainRef: "eip155:4663";
  producer: "chainstack-robinhood";
  producerSequence: string;
  oldestSequence: string;
  measuredAt: string;
  latestObservedAt: string | null;
  freshness: "live" | "stale" | "unavailable";
  worker: Record<string, unknown> | null;
  sourceFingerprint: string;
  coverage: { rows: number };
  rows: RobinhoodTokenBoardRow[];
};

export type RobinhoodCandle = {
  time: string;
  quote_address: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume_token: string;
  volume_quote: string;
  trades: number;
  revision: number;
  change_sequence: string;
  candle_hash: string | null;
  status: "open" | "closed" | "revised";
  finality: "observed" | "confirmed";
  synthetic: boolean;
  first_block_number: string | null;
  last_block_number: string | null;
  observed_at: string;
};

export type RobinhoodCandleView = {
  contract: "market_candle_3s_v2";
  profile: "robinhood_chain_eip155_4663";
  resolution: "3s";
  token: string;
  chainRef: "eip155:4663";
  producer: "chainstack-robinhood";
  producerSequence: string;
  oldestSequence: string;
  measuredAt: string;
  latestObservedAt: string | null;
  freshness: "live" | "stale" | "unavailable";
  worker: Record<string, unknown> | null;
  sourceFingerprint: string;
  items: RobinhoodCandle[];
};

const ADDRESS = /^0x[a-f0-9]{40}$/;
const SEQUENCE = /^\d+$/;
const DECIMAL = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
const FINGERPRINT = /^sha256:[a-f0-9]{64}$/;

export function parseRobinhoodTokenBoard(value: unknown): RobinhoodTokenBoard | null {
  if (!isObject(value)) return null;
  if (
    value.contract !== "robinhood_token_board_v1"
    || value.schemaVersion !== 1
    || value.chainRef !== "eip155:4663"
    || value.producer !== "chainstack-robinhood"
    || !sequence(value.producerSequence)
    || !sequence(value.oldestSequence)
    || !isoDate(value.measuredAt)
    || !(value.latestObservedAt === null || isoDate(value.latestObservedAt))
    || !["live", "stale", "unavailable"].includes(String(value.freshness))
    || !FINGERPRINT.test(String(value.sourceFingerprint ?? ""))
    || !Array.isArray(value.rows)
    || value.rows.length > 500
    || !isObject(value.coverage)
    || value.coverage.rows !== value.rows.length
    || !(value.worker === null || (isObject(value.worker) && typeof value.worker.status === "string" && value.worker.status.length <= 32))
  ) return null;
  if (!value.rows.every(isBoardRow)) return null;
  return value as RobinhoodTokenBoard;
}

export function parseRobinhoodCandleView(value: unknown, address?: string): RobinhoodCandleView | null {
  if (!isObject(value)) return null;
  if (
    value.contract !== "market_candle_3s_v2"
    || value.profile !== "robinhood_chain_eip155_4663"
    || value.resolution !== "3s"
    || value.chainRef !== "eip155:4663"
    || value.producer !== "chainstack-robinhood"
    || !ADDRESS.test(String(value.token ?? ""))
    || (address && value.token !== address.toLowerCase())
    || !sequence(value.producerSequence)
    || !sequence(value.oldestSequence)
    || !isoDate(value.measuredAt)
    || !(value.latestObservedAt === null || isoDate(value.latestObservedAt))
    || !["live", "stale", "unavailable"].includes(String(value.freshness))
    || !FINGERPRINT.test(String(value.sourceFingerprint ?? ""))
    || !(value.worker === null || (isObject(value.worker) && typeof value.worker.status === "string" && value.worker.status.length <= 32))
    || !Array.isArray(value.items)
    || value.items.length > 20_000
  ) return null;
  if (!value.items.every(isCandle)) return null;
  return value as RobinhoodCandleView;
}

export function parseRobinhoodCandleEvent(value: unknown, address: string): { sequence: number; candle: RobinhoodCandle | null; removedAt: number | null } | null {
  if (!isObject(value) || value.schema_version !== "robinhood_market_evidence_v1") return null;
  if (value.chain_ref !== "eip155:4663" || value.producer !== "chainstack-robinhood") return null;
  if (!sequence(value.producer_sequence) || value.address !== address.toLowerCase() || !isObject(value.payload)) return null;
  const producerSequence = Number(value.producer_sequence);
  if (value.event_kind === "candle_removed") {
    const payload = value.payload;
    if (payload.removed !== true || payload.tokenAddress !== address.toLowerCase() || !isoDate(payload.bucketTime)) return null;
    return { sequence: producerSequence, candle: null, removedAt: Math.floor(Date.parse(String(payload.bucketTime)) / 1000) };
  }
  if (!["market_activity_snapshot", "trade_bucket_closed"].includes(String(value.event_kind))) return null;
  const candle = candleFromEvidence(value.payload, producerSequence, String(value.observed_at ?? ""));
  return candle ? { sequence: producerSequence, candle, removedAt: null } : null;
}

function isBoardRow(value: unknown): value is RobinhoodTokenBoardRow {
  if (!isObject(value) || !ADDRESS.test(String(value.address ?? ""))) return false;
  return stringOrNull(value.name, 120)
    && stringOrNull(value.symbol, 32)
    && (value.decimals === null || (Number.isInteger(value.decimals) && Number(value.decimals) >= 0 && Number(value.decimals) <= 255))
    && stringOrNull(value.launcher_id, 120)
    && (value.creator_address === null || ADDRESS.test(String(value.creator_address)))
    && (value.launched_at === null || isoDate(value.launched_at))
    && (value.quote_address === null || ADDRESS.test(String(value.quote_address)))
    && decimalOrNull(value.price_quote)
    && (value.last_trade_at === null || isoDate(value.last_trade_at))
    && decimal(value.volume_quote_24h)
    && (sequence(value.trades_24h) || (Number.isInteger(value.trades_24h) && Number(value.trades_24h) >= 0));
}

function isCandle(value: unknown): value is RobinhoodCandle {
  if (!isObject(value)) return false;
  return sequence(value.time)
    && Number(value.time) % 3 === 0
    && ADDRESS.test(String(value.quote_address ?? ""))
    && [value.open, value.high, value.low, value.close, value.volume_token, value.volume_quote].every(decimal)
    && Number.isInteger(value.trades)
    && Number(value.trades) >= 0
    && Number.isInteger(value.revision)
    && Number(value.revision) > 0
    && sequence(value.change_sequence)
    && (value.candle_hash === null || FINGERPRINT.test(String(value.candle_hash)))
    && ["open", "closed", "revised"].includes(String(value.status))
    && ["observed", "confirmed"].includes(String(value.finality))
    && typeof value.synthetic === "boolean"
    && (!value.synthetic || (value.trades === 0 && Number(value.volume_token) === 0 && Number(value.volume_quote) === 0))
    && (value.first_block_number === null || sequence(value.first_block_number))
    && (value.last_block_number === null || sequence(value.last_block_number))
    && isoDate(value.observed_at);
}

function candleFromEvidence(value: Record<string, unknown>, producerSequence: number, observedAt: string): RobinhoodCandle | null {
  const bucketMs = Date.parse(String(value.bucketTime ?? ""));
  const candle: RobinhoodCandle = {
    time: String(Math.floor(bucketMs / 1000)),
    quote_address: String(value.quoteAddress ?? ""),
    open: String(value.open ?? ""),
    high: String(value.high ?? ""),
    low: String(value.low ?? ""),
    close: String(value.close ?? ""),
    volume_token: String(value.volumeToken ?? ""),
    volume_quote: String(value.volumeQuote ?? ""),
    trades: Number(value.trades),
    revision: Number(value.revision),
    change_sequence: String(producerSequence),
    candle_hash: typeof value.candleHash === "string" ? value.candleHash : null,
    status: value.status as RobinhoodCandle["status"],
    finality: value.finality as RobinhoodCandle["finality"],
    synthetic: value.synthetic === true,
    first_block_number: value.firstBlockNumber === null ? null : String(value.firstBlockNumber ?? ""),
    last_block_number: value.lastBlockNumber === null ? null : String(value.lastBlockNumber ?? ""),
    observed_at: observedAt,
  };
  return Number.isFinite(bucketMs) && isCandle(candle) ? candle : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function sequence(value: unknown): boolean { return SEQUENCE.test(String(value ?? "")); }
function decimal(value: unknown): boolean { return DECIMAL.test(String(value ?? "")) && Number.isFinite(Number(value)); }
function decimalOrNull(value: unknown): boolean { return value === null || decimal(value); }
function isoDate(value: unknown): boolean { return typeof value === "string" && Number.isFinite(Date.parse(value)); }
function stringOrNull(value: unknown, maxLength: number): boolean {
  return value === null || (typeof value === "string" && value.length <= maxLength);
}
