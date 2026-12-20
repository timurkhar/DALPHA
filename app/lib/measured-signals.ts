import {
  arrayValue,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";

export type MeasuredSignalStatus = "pending" | "evaluated" | "unavailable";
export type MeasuredSignalIdentityStatus = "resolved" | "partial" | "ambiguous";

export type MeasuredSignalSurface = {
  platform: string;
  sourceUrl: string | null;
  sourceAccount: string;
  eventAt: string;
  text: string;
  contentAuthor: string;
  surfacePublisher: string;
  amplifier: string | null;
};

export type MeasuredSignal = {
  id: string;
  eventAt: string;
  /** When a late Telegram call reached DALPHA; eventAt stays its post time. */
  arrivedAt?: string | null;
  horizon: string | null;
  status: MeasuredSignalStatus;
  marketStatus: string | null;
  qualificationReason: string | null;
  call: {
    sourceCallKey: string;
    touchKey: string;
    episodeKey: string;
    cycleKey: string | null;
    firstTouchKey: string;
    firstSourceUrl: string | null;
    touchRole: string;
    mentionOrdinal: number;
    mentionCount: number;
    marketAtThisPostUsd: number | null;
    marketAtThisPostSol: number | null;
  } | null;
  source: {
    actorKey: string;
    handle: string;
    displayName: string;
    imageUrl: string | null;
    platform: string;
    sourceUrl: string | null;
    rank: number | null;
  };
  asset: {
    chainRef: string;
    mint: string;
    ticker: string | null;
    name: string | null;
    imageUrl: string | null;
    identityStatus: MeasuredSignalIdentityStatus;
  };
  evidence: {
    text: string;
  };
  postContext: {
    kind: "original" | "reply" | "quote" | "follow_up";
    parent: {
      sourceKey: string;
      availability: "available" | "reference_only";
      postId: string | null;
      handle: string;
      displayName: string;
      imageUrl: string | null;
      author: string | null;
      text: string | null;
      sourceUrl: string | null;
      eventAt: string | null;
    } | null;
  } | null;
  surfaces: MeasuredSignalSurface[];
  classification: {
    tone: string | null;
    intent: string | null;
    claimMode: string | null;
  };
  media: Array<{
    type: string;
    url: string;
    width: number | null;
    height: number | null;
  }>;
  outcome: {
    calledMarketCapUsd: number | null;
    calledMarketCapSol: number | null;
    peakMarketCapUsd: number | null;
    peakMarketCapSol: number | null;
    currentMarketCapUsd: number | null;
    currentMarketCapSol: number | null;
    peakMultiple: number | null;
    currentMultiple: number | null;
    marketAt: string | null;
    observedAt: string | null;
  };
  caller: {
    firstAt: string;
    firstCapUsd: number | null;
    firstCapSol: number | null;
    peakFromFirst: number | null;
    totalPosts: number;
    history: Array<{
      at: string;
      capUsd: number | null;
      capSol: number | null;
    }>;
  } | null;
  episodeContext: {
    actorTouchOrdinal: number;
    actorTouchCount: number;
    independentActorCount: number;
    totalTouchCount: number;
    firstEventAt: string;
    otherSources: Array<{
      actorKey: string;
      handle: string;
      displayName: string;
      imageUrl: string | null;
      platform: string;
      postCount: number;
    }>;
  } | null;
  signalChart: unknown;
};

export type MeasuredSignalSourceContext = {
  actorKey?: string;
  handle?: string;
  displayName?: string;
  imageUrl?: string | null;
  platform?: string;
  rank?: number | null;
};

export function measuredSignalFromPublicItem(
  item: JsonObject,
  sourceContext: MeasuredSignalSourceContext = {},
): MeasuredSignal | null {
  const source = objectValue(item.source);
  const asset = objectValue(item.asset);
  const evidence = objectValue(item.evidence);
  const outcome = objectValue(item.outcome);
  const marketAtPost = objectValue(item.marketAtPost);
  const classification = objectValue(item.signal);
  const postContext = objectValue(item.postContext);
  const parentContext = objectValue(postContext.parent);
  const caller = objectValue(item.caller);
  const call = objectValue(item.call);
  const episodeContext = objectValue(item.episodeContext);
  const object = objectValue(item.object);
  const objectIdentity = parseAssetObjectKey(textValue(object.key));
  const mint = textValue(item.mint, textValue(asset.mint, objectIdentity.mint));
  if (!mint) return null;

  const chainRef = textValue(
    item.chainRef,
    textValue(asset.chainRef, objectIdentity.chainRef || "solana:mainnet"),
  );
  const ticker = cleanTicker(
    textValue(item.ticker, textValue(asset.ticker, tickerFromTitle(textValue(item.title)))),
  );
  const name = cleanTokenName(textValue(item.name, textValue(asset.name, textValue(item.displayName))));
  const identityStatus = identityState(
    textValue(item.identityStatus, textValue(asset.identityStatus)),
    ticker,
    name,
  );
  const handle = normalizeHandle(textValue(
    source.handle,
    textValue(item.handle, sourceContext.handle ?? ""),
  ));
  const actorKey = textValue(
    source.actorKey,
    textValue(item.actorKey, sourceContext.actorKey ?? (handle ? `x:${handle}` : "")),
  );
  const eventAt = textValue(
    item.eventAt,
    textValue(evidence.eventAt, textValue(item.publishedAt)),
  );
  const mentionOrdinal = numberValue(call.mentionOrdinal)
    ?? numberValue(episodeContext.actorTouchOrdinal)
    ?? 1;
  const sourceUrl = textValue(source.sourceUrl, textValue(item.sourceUrl)) || null;
  const marketStatus = textValue(item.marketStatus);
  const status = measuredStatus(
    marketStatus === "partial" ? "pending" : textValue(marketStatus, textValue(item.outcomeStatus, textValue(outcome.status))),
    item,
    outcome,
    marketAtPost,
  );
  const media = arrayValue(item.media)
    .map((candidate) => {
      const row = objectValue(candidate);
      const url = textValue(row.url);
      if (!url) return null;
      return {
        type: textValue(row.type, "image"),
        url,
        width: numberValue(row.width),
        height: numberValue(row.height),
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .slice(0, 4);
  const surfaces = arrayValue(item.surfaces)
    .map((candidate) => {
      const row = objectValue(candidate);
      const platform = textValue(row.platform);
      const surfaceEventAt = textValue(row.eventAt, eventAt);
      const text = textValue(row.text);
      if (!platform || !surfaceEventAt || !text) return null;
      return {
        platform,
        sourceUrl: textValue(row.sourceUrl) || null,
        sourceAccount: normalizeHandle(textValue(row.sourceAccount)),
        eventAt: surfaceEventAt,
        text,
        contentAuthor: textValue(row.contentAuthor),
        surfacePublisher: textValue(row.surfacePublisher),
        amplifier: textValue(row.amplifier) || null,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .slice(0, 8);

  return {
    id: textValue(
      item.signalId,
      textValue(item.eligibilityKey, textValue(item.key, sourceUrl ?? `${chainRef}:${mint}:${eventAt}`)),
    ),
    eventAt,
    arrivedAt: textValue(item.arrivedAt) || null,
    horizon: textValue(item.horizon, textValue(outcome.horizon)) || null,
    status,
    marketStatus: marketStatus || null,
    qualificationReason: textValue(item.qualificationReason) || null,
    call: Object.keys(call).length || textValue(item.sourceCallKey)
      ? {
          sourceCallKey: textValue(call.sourceCallKey, textValue(item.sourceCallKey)),
          touchKey: textValue(call.touchKey, textValue(item.touchKey, textValue(item.signalId))),
          episodeKey: textValue(call.episodeKey, textValue(item.episodeKey)),
          cycleKey: textValue(call.cycleKey, textValue(item.cycleKey)) || null,
          firstTouchKey: textValue(call.firstTouchKey, textValue(item.firstTouchKey)),
          firstSourceUrl: textValue(call.firstSourceUrl) || null,
          touchRole: textValue(call.touchRole, textValue(item.role)),
          mentionOrdinal,
          mentionCount: numberValue(call.mentionCount)
            ?? numberValue(episodeContext.actorTouchCount)
            ?? 1,
          marketAtThisPostUsd: numberValue(call.marketAtThisPostUsd)
            ?? numberValue(marketAtPost.marketCapUsd),
          marketAtThisPostSol: numberValue(call.marketAtThisPostSol)
            ?? numberValue(marketAtPost.marketCapSol),
        }
      : null,
    source: {
      actorKey,
      handle,
      displayName: textValue(
        source.displayName,
        textValue(
          item.sourceDisplayName,
          textValue(item.authorName, sourceContext.displayName ?? handle),
        ),
      ),
      imageUrl: textValue(
        source.imageUrl,
        textValue(
          item.profileImageUrl,
          textValue(item.authorImageUrl, sourceContext.imageUrl ?? ""),
        ),
      ) || null,
      platform: textValue(source.platform, sourceContext.platform ?? "x"),
      sourceUrl,
      rank: numberValue(source.rank)
        ?? numberValue(item.sourceRank)
        ?? sourceContext.rank
        ?? null,
    },
    asset: {
      chainRef,
      mint,
      ticker,
      name,
      imageUrl: textValue(asset.imageUrl, textValue(item.assetImageUrl)) || null,
      identityStatus,
    },
    evidence: {
      text: textValue(
        evidence.text,
        textValue(
          item.text,
          textValue(item.summary, "Original source call without a public text excerpt."),
        ),
      ),
    },
    postContext: ["original", "reply", "quote", "follow_up"].includes(textValue(postContext.kind))
      ? {
          kind: textValue(postContext.kind) as "original" | "reply" | "quote" | "follow_up",
          parent: Object.keys(parentContext).length
            ? (() => {
              const parentHandle = normalizeHandle(textValue(
                parentContext.handle,
                textValue(parentContext.author),
              ));
              return {
                sourceKey: textValue(
                  parentContext.sourceKey,
                  textValue(parentContext.postId),
                ),
                availability: textValue(parentContext.availability) === "available"
                  ? "available"
                  : "reference_only",
                postId: textValue(parentContext.postId) || null,
                handle: parentHandle,
                displayName: textValue(
                  parentContext.displayName,
                  parentHandle || "Referenced account",
                ),
                imageUrl: textValue(parentContext.imageUrl) || null,
                author: textValue(
                    parentContext.author,
                    textValue(
                      parentContext.displayName,
                      parentHandle,
                    ),
                ) || null,
                text: textValue(parentContext.text) || null,
                sourceUrl: textValue(parentContext.sourceUrl) || null,
                eventAt: textValue(parentContext.eventAt) || null,
              };
            })()
            : null,
        }
      : null,
    surfaces,
    classification: {
      tone: textValue(classification.tone) || null,
      intent: textValue(classification.intent) || null,
      claimMode: textValue(classification.claimMode) || null,
    },
    media,
    outcome: {
      calledMarketCapUsd: numberValue(outcome.calledMarketCapUsd)
        ?? numberValue(item.calledMarketCapUsd)
        ?? numberValue(caller.firstCapUsd)
        ?? (mentionOrdinal === 1 ? numberValue(marketAtPost.marketCapUsd) : null),
      calledMarketCapSol: numberValue(outcome.calledMarketCapSol)
        ?? numberValue(item.calledMarketCapSol)
        ?? numberValue(caller.firstCapSol)
        ?? (mentionOrdinal === 1 ? numberValue(marketAtPost.marketCapSol) : null),
      peakMarketCapUsd: numberValue(outcome.peakMarketCapUsd)
        ?? numberValue(item.peakMarketCapUsd),
      peakMarketCapSol: numberValue(outcome.peakMarketCapSol)
        ?? numberValue(item.peakMarketCapSol),
      currentMarketCapUsd: numberValue(outcome.currentMarketCapUsd)
        ?? numberValue(item.currentMarketCapUsd),
      currentMarketCapSol: numberValue(outcome.currentMarketCapSol)
        ?? numberValue(item.currentMarketCapSol),
      peakMultiple: numberValue(outcome.peakMultiple)
        ?? numberValue(item.peakMultiple),
      currentMultiple: numberValue(outcome.currentMultiple)
        ?? numberValue(item.currentMultiple),
      marketAt: textValue(outcome.marketAt, textValue(item.marketAt)) || null,
      observedAt: textValue(outcome.observedAt, textValue(item.outcomeObservedAt)) || null,
    },
    caller: Object.keys(caller).length
      ? {
          firstAt: textValue(caller.firstAt),
          firstCapUsd: numberValue(caller.firstCapUsd),
          firstCapSol: numberValue(caller.firstCapSol),
          peakFromFirst: numberValue(caller.peakFromFirst),
          totalPosts: numberValue(caller.totalPosts) ?? 0,
          history: arrayValue(caller.history).map((candidate) => {
            const row = objectValue(candidate);
            return {
              at: textValue(row.at),
              capUsd: numberValue(row.capUsd),
              capSol: numberValue(row.capSol),
            };
          }),
        }
      : null,
    episodeContext: Object.keys(episodeContext).length
      ? {
          actorTouchOrdinal: numberValue(episodeContext.actorTouchOrdinal) ?? 1,
          actorTouchCount: numberValue(episodeContext.actorTouchCount) ?? 1,
          independentActorCount: numberValue(episodeContext.independentActorCount) ?? 1,
          totalTouchCount: numberValue(episodeContext.totalTouchCount) ?? 1,
          firstEventAt: textValue(episodeContext.firstEventAt, eventAt),
          otherSources: arrayValue(episodeContext.otherSources)
            .map((candidate) => {
              const row = objectValue(candidate);
              const actorKey = textValue(row.actorKey);
              const sourceHandle = normalizeHandle(textValue(row.handle));
              if (!actorKey && !sourceHandle) return null;
              return {
                actorKey,
                handle: sourceHandle,
                displayName: textValue(row.displayName, sourceHandle || actorKey),
                imageUrl: textValue(row.imageUrl) || null,
                platform: textValue(row.platform, "x"),
                postCount: numberValue(row.postCount) ?? 1,
              };
            })
            .filter((row): row is NonNullable<typeof row> => row !== null)
            .slice(0, 5),
        }
      : null,
    signalChart: item.signalChart,
  };
}

function measuredStatus(
  value: string,
  item: JsonObject,
  outcome: JsonObject,
  marketAtPost: JsonObject,
): MeasuredSignalStatus {
  if (value === "evaluated" || value === "pending" || value === "unavailable") {
    return value;
  }
  return [
    outcome.peakMarketCapUsd,
    outcome.currentMarketCapUsd,
    outcome.calledMarketCapSol,
    outcome.peakMarketCapSol,
    outcome.currentMarketCapSol,
    outcome.peakMultiple,
    outcome.currentMultiple,
    item.peakMarketCapUsd,
    item.currentMarketCapUsd,
    item.calledMarketCapSol,
    item.peakMarketCapSol,
    item.currentMarketCapSol,
    item.peakMultiple,
    item.currentMultiple,
    marketAtPost.marketCapUsd,
    marketAtPost.marketCapSol,
  ].some((candidate) => numberValue(candidate) !== null)
    ? "evaluated"
    : "pending";
}

function identityState(
  value: string,
  ticker: string | null,
  name: string | null,
): MeasuredSignalIdentityStatus {
  if (value === "ambiguous") return "ambiguous";
  if (value === "resolved" && (ticker || name)) return "resolved";
  return ticker || name ? "resolved" : "partial";
}

function cleanTicker(value: string): string | null {
  const ticker = value.trim().replace(/^\$/, "").toUpperCase();
  return ticker && ticker !== "TOKEN" && ticker !== "UNKNOWN" ? ticker : null;
}

function cleanTokenName(value: string): string | null {
  const name = value.trim();
  return name && !/^(token|unknown token)$/i.test(name) ? name : null;
}

function tickerFromTitle(value: string): string {
  const match = value.match(/^\$([A-Za-z0-9_]{1,32})\s+measured call$/i);
  return match?.[1] ?? "";
}

function normalizeHandle(value: string): string {
  return value.trim().replace(/^@/, "");
}

function parseAssetObjectKey(value: string): { chainRef: string; mint: string } {
  const parts = value.split(":").filter(Boolean);
  if (parts.length < 2) return { chainRef: "", mint: value };
  return {
    chainRef: parts.slice(0, -1).join(":"),
    mint: parts.at(-1) ?? "",
  };
}
