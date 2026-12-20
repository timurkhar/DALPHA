import { numberValue, objectValue } from "@/lib/contracts";

export type PublicWalletPerformance = {
  pnl: number | null;
  realized: number | null;
  winrate: number | null;
  tokenCount: number | null;
  state: "measured" | "insufficient_sample" | "unavailable";
};

export function publicWalletPerformance(value: unknown): PublicWalletPerformance {
  const performance = objectValue(value);
  const rawPnl = numberValue(performance.pnl);
  const rawRealized = numberValue(performance.realized);
  const winrate = numberValue(performance.winrate);
  const tokenCount = numberValue(performance.tokenCount)
    ?? numberValue(performance.tokenNum);
  const hasMeasuredSample = tokenCount !== null && tokenCount > 0;
  const hasAnyPerformance = rawPnl !== null
    || rawRealized !== null
    || winrate !== null
    || tokenCount !== null;

  return {
    // A ratio without its measured token sample is not display-safe. Provider
    // caches have historically mixed return ratios and already-percent values,
    // producing spectacular but unverifiable public PnL figures.
    pnl: hasMeasuredSample ? rawPnl : null,
    realized: hasMeasuredSample ? rawRealized : null,
    winrate,
    tokenCount,
    state: hasMeasuredSample
      ? "measured"
      : hasAnyPerformance
        ? "insufficient_sample"
        : "unavailable",
  };
}
