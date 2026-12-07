"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import { objectValue, textValue, type JsonObject, type PublicCollection } from "@/lib/contracts";

import { feedPaginationAfterPoll, isStaleOlderPage, mergeFeedItems } from "./feed-pages";
import { publicFeedItemKey, PublicFeedSurface } from "./public-feed-surface";

// Keep browser polling aligned with the public gateway cache. A shorter loop
// creates no fresher stored data and only amplifies shared beta read traffic.
const LIVE_REFRESH_MS = 30_000;
const ARRIVAL_HOLD_MS = 2_400;
const INITIAL_EXPANSION_DELAY_MS = 750;

export function LivePublicFeed({
  initialGeneratedAt,
  initialItems,
  initialOnline,
  initialPagination,
  initialStats,
  initialScope,
}: {
  initialGeneratedAt: string;
  initialItems: JsonObject[];
  initialOnline: boolean;
  initialPagination: JsonObject;
  initialStats: JsonObject;
  initialScope: "all" | "dalpha";
}) {
  const pathname = usePathname();
  const [items, setItems] = useState(initialItems);
  const [generatedAt, setGeneratedAt] = useState(initialGeneratedAt);
  const [apiOnline, setApiOnline] = useState(initialOnline);
  const [pagination, setPagination] = useState(initialPagination);
  const [stats, setStats] = useState(initialStats);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [newItemKeys, setNewItemKeys] = useState<string[]>([]);
  const [scope, setScope] = useState<"all" | "dalpha">(initialScope);
  const knownKeys = useRef(new Set(initialItems.map(publicFeedItemKey)));
  const olderLoaded = useRef(false);
  /** Bumped on every scope change; an older-page read from an earlier generation is dropped. */
  const scopeGeneration = useRef(0);

  useEffect(() => {
    let disposed = false;
    let arrivalTimer: number | undefined;
    let firstForScope = true;

    async function refresh(fresh = false) {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch(`/api/live/feed?scope=${scope}${fresh ? "&fresh=1" : ""}`, { cache: "no-store" });
        if (!response.ok) {
          if (!disposed) setApiOnline(false);
          return;
        }
        const payload = await response.json() as PublicCollection;
        const nextItems = Array.isArray(payload.items) ? payload.items : [];
        const arrived = nextItems
          .map(publicFeedItemKey)
          .filter((key) => key && !knownKeys.current.has(key));
        if (disposed) return;
        setItems((current) => firstForScope ? nextItems : mergeFeedItems(nextItems, current, publicFeedItemKey));
        if (firstForScope) knownKeys.current = new Set();
        firstForScope = false;
        for (const item of nextItems) knownKeys.current.add(publicFeedItemKey(item));
        setGeneratedAt(textValue(payload.dataAsOf, textValue(payload.generatedAt)));
        setPagination((current) => feedPaginationAfterPoll(current, objectValue(payload.pagination), olderLoaded.current));
        setStats(objectValue(payload.stats));
        setApiOnline(response.headers.get("X-Public-Cache") !== "stale"
          && !/(?:^|,)\s*110\b/.test(response.headers.get("Warning") ?? ""));
        if (arrived.length) {
          setNewItemKeys(arrived);
          if (arrivalTimer) window.clearTimeout(arrivalTimer);
          arrivalTimer = window.setTimeout(() => setNewItemKeys([]), ARRIVAL_HOLD_MS);
        }
      } catch {
        if (!disposed) setApiOnline(false);
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh(true);
    };
    const onPageShow = () => void refresh(true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    // The server sends a compact first screen. Expand it after hydration so
    // the initial HTML/RSC payload stays small without hiding older evidence.
    const initialExpansion = window.setTimeout(() => void refresh(true), INITIAL_EXPANSION_DELAY_MS);
    const interval = window.setInterval(() => void refresh(), LIVE_REFRESH_MS);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      window.clearTimeout(initialExpansion);
      window.clearInterval(interval);
      if (arrivalTimer) window.clearTimeout(arrivalTimer);
    };
  }, [scope, pathname]);

  async function loadOlder() {
    const cursor = textValue(pagination.nextCursor);
    if (!cursor || loadingOlder) return;
    const generation = scopeGeneration.current;
    const stale = () => isStaleOlderPage(generation, scopeGeneration.current);
    setLoadingOlder(true);
    try {
      const response = await fetch(
        `/api/live/feed?scope=${scope}&limit=30&before=${encodeURIComponent(cursor)}`,
        { cache: "no-store" },
      );
      if (stale()) return;
      if (!response.ok) {
        setApiOnline(false);
        return;
      }
      const payload = await response.json() as PublicCollection;
      // The scope may have changed while the body was read; its rows and cursor are not ours any more.
      if (stale()) return;
      const older = Array.isArray(payload.items) ? payload.items : [];
      setItems((current) => mergeFeedItems(current, older, publicFeedItemKey));
      for (const item of older) knownKeys.current.add(publicFeedItemKey(item));
      olderLoaded.current = true;
      setPagination(objectValue(payload.pagination));
      setStats(objectValue(payload.stats));
      setApiOnline(response.headers.get("X-Public-Cache") !== "stale"
        && !/(?:^|,)\s*110\b/.test(response.headers.get("Warning") ?? ""));
    } catch {
      if (!stale()) setApiOnline(false);
    } finally {
      // A dropped read must not clear the flag of a newer read in the new scope.
      if (!stale()) setLoadingOlder(false);
    }
  }

  function changeScope(nextScope: "all" | "dalpha") {
    if (nextScope === scope) return;
    // A selected scope must never retain rows or cursors owned by the prior
    // scope while its canonical projection is loading (or if that read fails).
    setItems([]);
    setPagination({});
    setStats({});
    setNewItemKeys([]);
    knownKeys.current = new Set();
    olderLoaded.current = false;
    scopeGeneration.current += 1;
    setLoadingOlder(false);
    setScope(nextScope);
  }

  return (
    <PublicFeedSurface
      apiOnline={apiOnline}
      episodes={[]}
      generatedAt={generatedAt}
      narratives={[]}
      newItemKeys={newItemKeys}
      onLoadOlder={textValue(pagination.nextCursor) ? loadOlder : undefined}
      onScopeChange={changeScope}
      published={items}
      scope={scope}
      stats={stats}
      tweets={[]}
      loadingOlder={loadingOlder}
    />
  );
}
