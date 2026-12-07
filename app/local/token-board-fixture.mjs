export function createTokenBoard(assets) {
  const startedAt = Date.now();
  function snapshot() {
    const sequence = Math.floor((Date.now() - startedAt) / 1000) + 1;
    const time = startedAt + (sequence - 1) * 1000;
    const rows = assets.map(({ mint, ticker, name }, index) => {
      const flow = 35 - index * 4 + sequence % 7;
      return {
        mint, symbol: ticker, name, rank: index + 1, imageUrl: null,
        websiteUrl: null, xUrl: null, telegramUrl: null, metadataSource: "fixture",
        ageSec: 360 + index * 120, originAt: startedAt - (360 + index * 120) * 1000, originSource: "fixture",
        marketCapUsd: 180000 - index * 23000 + sequence % 7 * 400,
        marketCapSol: 1220 - index * 120, volume3sSol: flow / 4, volume15sSol: flow,
        trades15s: 48 - index * 4, buyPercent: 60 - index * 4, growth: 13 - index * 3,
        series: [21, 24, 23, 27, 24, 29, flow], systemRank: 91 - index * 7,
        rankStatus: "confirmed", rankHolderScore: 82 - index * 6,
        holderStatus: "ready", holderHealthStatus: "ready", holderRiskLevel: "low",
        holderScore: 82 - index * 6, holderCount: 387 - index * 40,
        tradingHolderCount: 213 - index * 20, top10Percent: 24 + index * 2,
        holderQualityCoverage: 0.68, holderQualityWeighted: 71 - index * 4,
        smartWallets: 13 - index, devWallets: 1, holderSource: "fixture", holderAvailableAt: startedAt,
        holderRevision: "demo-holders-1", farmState: "clear", farmerRiskScore: 8 + index * 4,
        pvpState: "ready", pvpGroupSize: 2, pvpGroupTone: 0.3,
        dataAsOf: time, rowRevision: String(sequence),
      };
    });
    return {
      contract: "public_token_board_view_v2", schemaVersion: 2, available: true,
      freshness: "live", reason: "ok", sequence, generatedAt: time, fetchedAt: time,
      producerUpdatedAt: time, producerStatus: "running", source: "local-mock",
      tracked: rows.length, producer: { status: "running", running: true, runtimeProfile: "local-mock", tracked: rows.length },
      coverage: { rows: rows.length, holdersReady: rows.length, holdersMissing: 0, pvpReady: rows.length },
      holderSources: ["fixture"], rankMode: "system_rank", rows,
    };
  }
  function stream(response) {
    response.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
    });
    const send = (payload) => response.write(`event: ${payload.kind}\ndata: ${JSON.stringify({
      contract: "public_token_board_event_v2", schemaVersion: 2, emittedAt: Date.now(), ...payload,
    })}\n\n`);
    let current = snapshot();
    send({ kind: "snapshot", sequence: current.sequence, baseSequence: null, board: current });
    const timer = setInterval(() => {
      const { rows, ...meta } = snapshot();
      if (meta.sequence === current.sequence) return;
      send({
        kind: "delta", sequence: meta.sequence, baseSequence: current.sequence, meta,
        upserts: [], removed: [], order: null,
        patches: rows.map(({ mint, volume3sSol, volume15sSol, marketCapUsd, series, dataAsOf, rowRevision }) =>
          ({ mint, volume3sSol, volume15sSol, marketCapUsd, series, dataAsOf, rowRevision })),
      });
      current = { ...meta, rows };
    }, 750);
    response.on("close", () => clearInterval(timer));
  }
  return { snapshot, stream };
}
