"use client";

import { useEffect, useRef, useState } from "react";

import { PfVolumeMarketChart } from "@/components/pf-volume-market-chart";
import {
  chartFlowPoints,
  numberValue,
  objectValue,
  type PublicTokenChartContextPoint,
  type PublicTokenChartFlowPoint,
  type PublicTokenSocialMarker,
} from "@/lib/contracts";
import {
  parseMarketCandle,
  parseMarketStreamReady,
  upsertMarketCandle,
} from "@/lib/market-candle-stream-contract";

const POLLING_FALLBACK_MS = 10_000;

export function PfVolumeLiveMarketChart({
  context,
  flow,
  focusAt,
  initialSequence,
  mint,
  socialMarkers = [],
}: {
  context: PublicTokenChartContextPoint[];
  flow: PublicTokenChartFlowPoint[];
  focusAt?: string | number | null;
  initialSequence: number;
  mint: string;
  socialMarkers?: PublicTokenSocialMarker[];
}) {
  const [liveFlow, setLiveFlow] = useState(flow);
  const cursor = useRef(Math.max(0, Math.floor(initialSequence)));

  useEffect(() => {
    setLiveFlow(flow);
    cursor.current = Math.max(0, Math.floor(initialSequence));
  }, [flow, initialSequence, mint]);

  useEffect(() => {
    if (!mint) return;
    let cancelled = false;
    let pollTimer: number | null = null;
    const url = new URL("/api/live/token-chart/stream", window.location.origin);
    url.searchParams.set("mint", mint);
    url.searchParams.set("afterSequence", String(cursor.current));
    const source = new EventSource(url);

    const readSnapshot = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      const snapshotUrl = new URL("/api/live/token-chart", window.location.origin);
      snapshotUrl.searchParams.set("mint", mint);
      snapshotUrl.searchParams.set("limit", "2000");
      try {
        const response = await fetch(snapshotUrl, { cache: "no-store" });
        const payload = objectValue(await response.json().catch(() => null));
        const sequence = numberValue(payload.sequence);
        const nextFlow = chartFlowPoints(payload.flow);
        if (
          !response.ok
          || payload.contract !== "public_token_chart_v1"
          || payload.mint !== mint
          || sequence === null
          || !Number.isInteger(sequence)
          || sequence < cursor.current
        ) return;
        cursor.current = sequence;
        setLiveFlow(nextFlow);
      } catch {
        // Keep the last contract-valid market history while polling recovers.
      }
    };
    const enterPollingFallback = () => {
      source.close();
      if (pollTimer !== null) return;
      void readSnapshot();
      pollTimer = window.setInterval(() => void readSnapshot(), POLLING_FALLBACK_MS);
    };

    const onReady = (event: MessageEvent<string>) => {
      try {
        const ready = parseMarketStreamReady(JSON.parse(event.data), mint);
        if (ready) cursor.current = Math.max(cursor.current, ready.sequence);
      } catch {
        // Invalid upstream events are ignored; the last valid cursor remains.
      }
    };
    const onCandle = (event: MessageEvent<string>) => {
      try {
        const candle = parseMarketCandle(JSON.parse(event.data), mint);
        if (!candle || candle.sequence <= cursor.current) return;
        cursor.current = candle.sequence;
        setLiveFlow((current) => upsertMarketCandle(current, candle));
      } catch {
        // Invalid upstream events are ignored; EventSource keeps replay state.
      }
    };
    source.addEventListener("ready", onReady as EventListener);
    source.addEventListener("candle", onCandle as EventListener);
    source.onerror = enterPollingFallback;
    return () => {
      cancelled = true;
      source.removeEventListener("ready", onReady as EventListener);
      source.removeEventListener("candle", onCandle as EventListener);
      source.close();
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [initialSequence, mint]);

  if (!liveFlow.length) {
    return (
      <div className="chart-source-note" role="status">
        Waiting for PF Volume history or the next canonical 3-second market candle.
      </div>
    );
  }

  return (
    <PfVolumeMarketChart
      context={context}
      flow={liveFlow}
      focusAt={focusAt}
      socialMarkers={socialMarkers}
    />
  );
}
