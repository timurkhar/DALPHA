import http from "node:http";
import fs from "node:fs";
import { createTokenBoard } from "./token-board-fixture.mjs";


const paidProjectBrief = JSON.parse(fs.readFileSync(new URL("./fixtures/paid-project-brief.json", import.meta.url), "utf8"));

const port = Number(process.env.PLAYWRIGHT_GATEWAY_PORT || 4100);

const mint = "DalphaExactMint11111111111111111111111111111";
const ansemMint = "HboDWXhpQs4NcqEdE9fMfPGn6Ddg19AKFp7eSbpC7Jg1";
const paidMint = "4F7e1UPMmg7JK6KkkQC8oA9ShYPPscvrBVjh21xMeeeR";
const alternateMint = "DalphaAltMint222222222222222222222222222222";
const unavailableMint = "UnavailableMint33333333333333333333333333333";
const walletAddress = "DZkr5Wzaqv2divFwMg8tBEVQo6GQKWr9Dmppbz2wega6";
const unavailableWalletAddress = "4n717pGDbtRDVDhJWoKZVmGmdSLwgYDw3iXD69X6Tkmg";
const now = "2026-08-09T08:00:00+00:00";
const currentPostAt = new Date().toISOString();
const activityDay = (index) => new Date(Date.UTC(2026, 6, 27 + index)).toISOString().slice(0, 10);
const mediaFixture = [
  { type: "photo", url: "/icon.svg?media=1", width: 1200, height: 900 },
  { type: "photo", url: "/icon.svg?media=2", width: 900, height: 1200 },
  { type: "photo", url: "/icon.svg?media=3", width: 1200, height: 800 },
  { type: "photo", url: "/icon.svg?media=4", width: 1000, height: 1000 },
];

const collection = (items = []) => ({
  contract: "public_fixture_v1",
  schemaVersion: 1,
  availability: "available",
  state: { coverage: items.length ? "populated" : "empty", freshness: "fresh" },
  dataAsOf: now,
  items,
  sources: [{ source: "playwright-fixture", dataAsOf: now, freshness: "fresh" }],
});

const motion = {
  entityType: "mint",
  entityKey: mint,
  title: "$DALPHA",
  displayName: "$DALPHA",
  ticker: "DALPHA",
  name: "DALPHA",
  summary: "8 mentions from 3 independent authors at 0.7 mentions per hour.",
  state: "hot",
  horizon: "12h",
  mentions: 8,
  independentAuthors: 3,
  previousIndependentAuthors: 1,
  momentum: 200,
  motionScore: 7.4,
  attentionShare: 100,
  candidateCount: 1,
  eventAt: now,
  object: { kind: "token", key: mint, ticker: "DALPHA", chainRef: "solana:mainnet" },
};

const reviewAssets = [
  { mint, ticker: "DALPHA", name: "DALPHA" },
  { mint: paidMint, ticker: "PAID", name: "PAID" },
  { mint: ansemMint, ticker: "CEDAR", name: "Cedar Network" },
  { mint: alternateMint, ticker: "DALPHA", name: "DALPHA Legacy" },
  { mint: "53BKLQCkE5CojVqokUuXyJ6BqVvtApZ7A7iyZBeDo4uY", ticker: "SECOND", name: "Second measured call" },
  { mint: "A9JXVVqFDnBeworo7xSnRx77p1ch6nk4ti8crb2dV14j", ticker: "ORBIT", name: "Orbit Research" },
];
const reviewMotions = reviewAssets.map((asset, index) => ({
  ...motion,
  entityKey: asset.mint, title: `$${asset.ticker}`, displayName: asset.name,
  ticker: asset.ticker, name: asset.name,
  summary: `${[42, 28, 17, 9, 6, 3][index]} mentions from ${[12, 8, 6, 4, 3, 2][index]} authors.`,
  state: ["hot", "rising", "cooling", "new", "rising", "cooling"][index],
  mentions: [42, 28, 17, 9, 6, 3][index],
  independentAuthors: [12, 8, 6, 4, 3, 2][index],
  recentIndependentAuthors: [12, 8, 6, 4, 3, 2][index],
  previousIndependentAuthors: [4, 4, 8, 0, 3, 4][index],
  momentum: [200, 100, -25, 100, 0, -50][index],
  motionScore: [9.2, 7.8, 6.1, 4.8, 3.6, 2.3][index],
  attentionShare: [40, 26.7, 16.2, 8.6, 5.7, 2.8][index],
  candidateCount: reviewAssets.length,
  eventAt: new Date(Date.parse(currentPostAt) - index * 11 * 60_000).toISOString(),
  latestPost: { handle: ["alice", "bob", "chainbrief", "builder", "demo_rey", "newcaller"][index], sourceUrl: `https://social.example/${["alice", "bob", "chainbrief", "builder", "demo_rey", "newcaller"][index]}/status/${201 + index}` },
  object: { kind: "token", key: asset.mint, ticker: asset.ticker, chainRef: "solana:mainnet" },
}));

const socialConversation = {
  ...collection([
    {
      entityType: "narrative",
      entityKey: "fact:launchpad-rivalry",
      title: "Launchpad rivalry",
      displayName: "Launchpad rivalry",
      summary: "Four independent sources connect the current attention wave to competing launch mechanics.",
      state: "accelerating",
      horizon: "30m",
      mentions: 7,
      independentAuthors: 4,
      attentionShare: 58.3,
      momentum: 21.6,
      confidence: 0.84,
      sourceLane: "social_conversation",
      topHandles: ["alice", "bob", "carol", "dave"],
      sourcePosts: [
        { id: "301", handle: "alice", text: "Launchpad competition is becoming the dominant conversation.", sourceUrl: "https://social.example/alice/status/301", eventAt: now },
        { id: "302", handle: "bob", text: "Creators are comparing launch mechanics rather than a single token.", sourceUrl: "https://social.example/bob/status/302", eventAt: now },
      ],
      eventAt: now,
      object: null,
    },
    {
      entityType: "project",
      entityKey: "fact:new-social-app",
      title: "New social app adoption",
      displayName: "New social app adoption",
      summary: "Independent posts are converging on a new social product rather than one tradable asset.",
      state: "emerging",
      horizon: "30m",
      mentions: 5,
      independentAuthors: 3,
      attentionShare: 41.7,
      momentum: 8.4,
      confidence: 0.72,
      sourceLane: "social_conversation",
      topHandles: ["alice", "erin", "frank"],
      sourcePosts: [{ id: "303", handle: "erin", text: "The product loop is spreading outside the original crypto crowd.", sourceUrl: "https://social.example/erin/status/303", eventAt: now }],
      eventAt: now,
      object: null,
    },
  ]),
  stats: { independentSources: 6, mentions: 12, sampleTokens: 0, mintsTotal: null },
};

const launchMeta = {
  ...collection([
    {
      entityType: "launch_meta",
      entityKey: "metadata:character-revival",
      title: "Retro character revival",
      displayName: "Retro character revival",
      summary: "Related character names and image families repeat across the current launch window.",
      state: "rising",
      horizon: "5m",
      mentions: 11,
      tokenCount: 11,
      attentionShare: 64.7,
      momentum: null,
      confidence: 0.76,
      sourceLane: "launch_meta",
      sampleTokens: ["PIXEL", "GOBLIN", "POCKET"],
      eventAt: now,
      object: null,
    },
    {
      entityType: "launch_meta",
      entityKey: "metadata:launchpad-battle",
      title: "Launchpad battle",
      displayName: "Launchpad battle",
      summary: "Launchpad references repeat in names, descriptions and linked social profiles.",
      state: "observed",
      horizon: "5m",
      mentions: 6,
      tokenCount: 6,
      attentionShare: 35.3,
      momentum: null,
      confidence: 0.68,
      sourceLane: "launch_meta",
      sampleTokens: ["ARENA", "MIGRATE"],
      eventAt: now,
      object: null,
    },
  ]),
  stats: { independentSources: 0, mentions: 17, sampleTokens: 5, mintsTotal: 94 },
};

const intelligenceGraph = {
  contract: "public_intelligence_graph_v1",
  schemaVersion: 1,
  availability: "available",
  state: { coverage: "populated", freshness: "fresh" },
  window: "30d",
  dataAsOf: now,
  metrics: { nodes: 4, relations: 3, accountsAvailable: 1, accountsIncluded: 1, accountsTruncated: false },
  nodes: [
    { id: "account:alice", type: "account", label: "@alice", displayName: "Alice Research", href: "/accounts/alice", imageUrl: "/dalpha-mark.svg", detail: "Reviewed account participating in this relationship window.", confidence: 0.88, val: 7, window: "2h" },
    { id: "token:dalpha", type: "token", label: "$DALPHA", displayName: "DALPHA", href: `/tokens/${mint}`, imageUrl: "/dalpha-mark.svg", detail: "Reviewed token participating in this relationship window.", confidence: 0.91, val: 9, window: "2h" },
    { id: "narrative:agents", type: "narrative", label: "AI agents", detail: "Reviewed narrative participating in this relationship window.", confidence: 0.82, val: 8, window: "6h" },
    { id: "wallet:alpha", type: "wallet", label: "7xQe…9F2a", detail: "Reviewed wallet participating in this relationship window.", confidence: 0.79, val: 6, window: "4h" },
  ],
  links: [
    { id: "rel:1", source: "account:alice", target: "token:dalpha", relation: "called", strength: 0.88, episodes: 3, state: "confirmed" },
    { id: "rel:2", source: "token:dalpha", target: "narrative:agents", relation: "belongs to", strength: 0.82, episodes: 2, state: "confirmed" },
    { id: "rel:3", source: "wallet:alpha", target: "token:dalpha", relation: "accumulated", strength: 0.79, episodes: 2, state: "strengthened" },
  ],
};

const agentConclusion = ({ insightId, object, title }) => ({
  insightId,
  version: 3,
  title,
  summary: "Independent confirmation increased while the exact-contract evidence trail remained bounded.",
  confidence: 0.78,
  horizon: "24h",
  invalidationRule: "Invalidate if independent authors fall below two or the exact-contract link is revoked.",
  publishedAt: now,
  object,
});

const token = {
  contract: "public_token_dossier_v1",
  schemaVersion: 1,
  availability: "available",
  state: { coverage: "partial", freshness: "fresh", pausedSources: ["pf-volume-chart", "pf-volume-holders", "pf-volume-flow"] },
  entity: { chainRef: "solana:mainnet", mint },
  identity: { availability: "available", name: "DALPHA", symbol: "DALPHA", sources: [] },
  market: {},
  chart: { availability: "paused", reason: "pf_volume_transport_paused", flow: [], context: [] },
  socialMarkers: collection([]),
  evidence: {
    contract: "public_token_evidence_v1",
    availability: "available",
    identity: { name: "DALPHA", symbol: "DALPHA" },
    summary: { mentions: 2, authors: 2, authorHandles: ["alice", "bob"], brainReferences: 0, onchainEvents: 0, evidenceStatus: "canonical" },
    situationAssessment: {
      stage: "independent_confirmation",
      tone: "positive",
      intent: "watch",
      riskTags: ["thin_liquidity"],
      confidence: 0.78,
      summary: "The stored Brain window sees broadening confirmation, with liquidity still the main invalidation risk.",
      changeFromPrior: "One additional independent author entered the evidence window.",
      observedAt: now,
      evidenceHandles: ["alice", "bob"],
    },
    signalHistory: [],
    callPerformance: null,
    appCalls: [],
    timeline: [
      {
        key: "201",
        platform: "x",
        handle: "alice",
        eventAt: currentPostAt,
        text: "$DALPHA is moving with independent confirmation.",
        engagement: 11,
        sourceUrl: "https://social.example/alice/status/201",
        signal: { tone: "positive", intent: "promotion", riskTags: [] },
        media: mediaFixture,
      },
      {
        key: "199",
        platform: "x",
        handle: "bob",
        eventAt: currentPostAt,
        text: "Liquidity is thin; caution on this exact token.",
        engagement: 3,
        sourceUrl: "https://social.example/bob/status/199",
        signal: { tone: "cautionary", intent: "risk_warning", riskTags: [] },
        media: [],
      },
      {
        signalId: "tg-touch-carol-calls-77",
        key: "telegram:carol_calls:77",
        sourcePostId: "telegram:carol_calls:77",
        platform: "telegram",
        handle: "carol_calls",
        authorName: "carol_calls",
        authorImageUrl: null,
        canonicalActorKey: "telegram:carol_calls",
        contentAuthor: "carol_calls",
        surfacePublisher: "carol_calls",
        amplifier: null,
        eventKind: "independent_confirmation",
        eventAt: currentPostAt,
        chainRef: "solana:mainnet",
        mint,
        sourceCallKey: `source-call:telegram:carol_calls:solana:mainnet:${mint}`,
        text: `CA: ${mint}`,
        engagement: 0,
        views: 0,
        sourceUrl: "https://social.example/carol_calls/77",
        signal: {},
        call: {
          sourceCallKey: `source-call:telegram:carol_calls:solana:mainnet:${mint}`,
          touchKey: "tg-touch-carol-calls-77",
          firstTouchKey: null,
          firstSourceUrl: null,
          mentionOrdinal: null,
          mentionCount: null,
          touchRole: "independent_confirmation",
        },
        marketAtPost: null,
        outcome: null,
        media: [],
        source: {
          actorKey: "telegram:carol_calls",
          handle: "carol_calls",
          displayName: "carol_calls",
          imageUrl: null,
          platform: "telegram",
          sourceUrl: "https://social.example/carol_calls/77",
          rank: null,
        },
        surfaces: [
          {
            platform: "telegram",
            sourceUrl: "https://social.example/carol_calls/77",
            sourceAccount: "carol_calls",
            eventAt: currentPostAt,
            text: `CA: ${mint}`,
            contentAuthor: "carol_calls",
            surfacePublisher: "carol_calls",
            amplifier: null,
          },
        ],
      },
    ],
    onchainTimeline: [],
    dataAsOf: now,
    sources: [{ source: "normalized-exact-token-mentions", dataAsOf: now, freshness: "fresh" }],
  },
  signalChart: null,
  holders: { availability: "paused", summary: {}, holders: [] },
  projectBrief: null,
  research: {
    projectBrief: null,
    publishedSignals: [agentConclusion({
      insightId: "token-conclusion-1",
      object: { kind: "token", key: `solana:mainnet:${mint}` },
      title: "$DALPHA confirmation broadened",
    })],
    situationAssessment: null,
    metrics: { publishedReports: 1, brainReferences: 1 },
  },
  sources: [{ source: "normalized-exact-token-mentions", dataAsOf: now, freshness: "fresh" }],
};

// Bounded public dossier capture used only for local visual review. The compact
// fields are copied from the stored CEDAR projection. The expanded details are
// a deliberately bounded design specimen assembled from the same local social
// capture so the collapsed/full-profile presentation can be reviewed without
// presenting the fixture as fresh production research.
const ansemProjectBrief = {
  title: "Cedar Network",
  symbol: "CEDAR",
  oneLineSummary: "Solana meme coin Cedar Network ($CEDAR) centered on creator Ansem and the 'attention as currency' narrative.",
  currentStage: "Active community meme with ecosystem-building claims and ongoing X engagement.",
  projectType: "meme",
  status: "MEME_ONLY",
  researchedAt: "2026-08-11T17:09:06.377161+00:00",
  keyTakeaways: [
    "Strong community amplification around the exact contract and Ansem association",
    "The public narrative treats attention itself as the asset",
    "Creator association is visible in conversation but does not prove deployment ownership",
  ],
  details: {
    originStory: "The stored public profile traces Cedar Network to a community narrative built around Ansem and the idea of attention as currency. The exact contract is preserved separately from broader CEDAR-themed discussion.",
    narrative: {
      mainStory: "A creator-linked Solana meme whose value proposition is cultural attention rather than a documented protocol or product.",
      origin: "Public conversation connects the asset to Ansem and a Black Bull identity; the bounded evidence does not independently establish who deployed the contract.",
      currentAngle: "Community posts focus on amplification, paired-token ideas and extending the CEDAR ecosystem narrative.",
      realityVsClaims: "The social narrative is active and contract-qualified. Product, utility and creator-ownership claims remain unverified unless a direct official source is attached.",
    },
    social: {
      activityState: "active",
      interestType: "mixed",
      activitySummary: "The local dossier contains 50 linked posts and multiple named sources. Recent visible examples include reaffirmation and independent confirmation, but repeated posts by one account are not counted as independent breadth.",
      topics: ["attention as currency", "Ansem association", "community amplification", "paired-token concepts"],
      importantAccounts: ["@demo_morgan", "@demo_avery", "@demo_river"],
    },
    verifiedFacts: [
      {
        claim: "An exact-contract post proposed CEDAR-pair mechanics with automatic buyback and burns.",
        sourceUrl: "https://social.example/demo_avery/status/1007765078984528000",
        sourceType: "x",
        observedAt: "2026-09-09T19:12:00+00:00",
      },
      {
        claim: "A second stored source referenced a related Raydium pool in the captured conversation.",
        sourceUrl: "https://social.example/demo_river/status/1008222367910846782",
        sourceType: "x",
        observedAt: "2026-09-11T01:29:00+00:00",
      },
    ],
    socialRisks: [
      "Narrative association with a public creator is not proof of contract ownership or endorsement.",
      "A high post count can still be concentrated among a small set of repeat accounts.",
      "The stored project profile is historical and should not be read as a live market conclusion.",
    ],
    catalysts: [
      "New independent authors joining the exact-contract conversation",
      "Direct official clarification of creator and community roles",
      "Evidence-backed delivery of the ecosystem ideas discussed by supporters",
    ],
    nextChecks: [
      "Reconfirm official X, website and Telegram ownership from direct sources",
      "Separate original theses from reposts and copied messages",
      "Refresh the profile after a material identity or narrative change",
    ],
    scores: {
      project_reality: 42,
      social_authenticity: 58,
      narrative_strength: 72,
      public_team_reputation: 45,
      confidence: 61,
    },
  },
};

const ansemToken = {
  ...structuredClone(token),
  entity: { chainRef: "solana:mainnet", mint: ansemMint },
  identity: {
    availability: "available",
    name: "Cedar Network",
    symbol: "CEDAR",
    imageUrl: null,
    twitterUrl: "https://social.example/demo_morgan",
    sources: [{ source: "stored-public-projection", dataAsOf: "2026-08-11T17:09:06.377161+00:00", freshness: "historical" }],
  },
  market: {
    source: "gmgn",
    name: "Cedar Network",
    symbol: "CEDAR",
    priceUsd: 0.15528904,
    marketCapUsd: 154880450,
    liquidityUsd: 2246647.5,
    volume24hUsd: 4656270,
    holderCount: 138079,
    launchpad: "pump",
    twitterUrl: "https://social.example/demo_morgan",
  },
  socialMarkers: collection([
    {
      key: "ansem-demo_avery-8",
      platform: "x",
      handle: "demo_avery",
      eventAt: "2026-09-09T19:12:00+00:00",
      text: "build a launchpad that can create ansem pairs that auto buyback and burns",
      sourceUrl: "https://social.example/demo_avery/status/1007765078984528000",
      role: "reaffirmation",
      mentionIndex: 8,
      isFirstCall: false,
      mentionMarketCapUsd: 170150992,
    },
    {
      key: "ansem-demo_river-17",
      platform: "x",
      handle: "demo_river",
      eventAt: "2026-09-11T01:29:00+00:00",
      text: "$kitty is a @Raydium pool btw",
      sourceUrl: "https://social.example/demo_river/status/1008222367910846782",
      role: "independent_confirmation",
      mentionIndex: 17,
      isFirstCall: false,
      mentionMarketCapUsd: 154880448,
    },
  ]),
  evidence: {
    ...structuredClone(token.evidence),
    identity: { name: "Cedar Network", symbol: "CEDAR" },
    summary: {
      mentions: 50,
      authors: 22,
      authorHandles: ["demo_avery", "demo_river"],
      brainReferences: 0,
      onchainEvents: 0,
      evidenceStatus: "canonical",
    },
    situationAssessment: null,
    callPerformance: {
      firstObservedHandle: "hdegroott",
      firstObservedAt: "2026-08-14T11:15:23+00:00",
      firstObservedMarketCapUsd: 188876368,
      currentMarketCapUsd: 201233216.415123,
      athMarketCapUsd: 201233216.415123,
      currentMultiple: 1.0654229459512,
      peakMultiple: 1.0654229459512,
      liquidityUsd: 2246647.5,
      holderCount: 138079,
    },
    timeline: [
      {
        key: "ansem-demo_avery-8",
        platform: "x",
        handle: "demo_avery",
        eventAt: "2026-09-09T19:12:00+00:00",
        text: "build a launchpad that can create ansem pairs that auto buyback and burns",
        sourceUrl: "https://social.example/demo_avery/status/1007765078984528000",
        engagement: 0,
        signal: { intent: "resolved_token_mention", riskTags: [] },
        media: [],
      },
      {
        key: "ansem-demo_river-17",
        platform: "x",
        handle: "demo_river",
        eventAt: "2026-09-11T01:29:00+00:00",
        text: "$kitty is a @Raydium pool btw",
        sourceUrl: "https://social.example/demo_river/status/1008222367910846782",
        engagement: 0,
        signal: { intent: "resolved_token_mention", riskTags: [] },
        media: [],
      },
    ],
    dataAsOf: "2026-09-11T02:05:00Z",
    sources: [{ source: "stored-public-projection", dataAsOf: "2026-09-11T02:05:00Z", freshness: "historical" }],
  },
  projectBrief: structuredClone(ansemProjectBrief),
  research: {
    projectBrief: structuredClone(ansemProjectBrief),
    publishedSignals: [],
    situationAssessment: null,
    metrics: { publishedReports: 0, brainReferences: 0 },
  },
  sources: [{ source: "stored-public-projection", dataAsOf: "2026-08-11T17:09:06.377161+00:00", freshness: "historical" }],
};

// Local-only product review capture. The project brief below is the reader-first
// design projection of the real prompt-v7 forced xAI run stored in an isolated
// PostgreSQL database. Market/identity
// fields are a separate GMGN snapshot for the exact mint. No production state
// or synthetic social evidence is represented here.
const paidToken = {
  ...structuredClone(token),
  entity: { chainRef: "solana:mainnet", mint: paidMint },
  identity: {
    availability: "available",
    name: "Paid",
    symbol: "PAID",
    imageUrl: "/dalpha-mark.svg",
    websiteUrl: "https://orbit.example/",
    twitterUrl: "https://social.example/Orbit Labs",
    telegramUrl: "https://social.example/Orbit Labsapp",
    sources: [{ source: "gmgn-token-metadata", dataAsOf: "2026-09-20T09:45:00+00:00", freshness: "captured" }],
  },
  market: {
    source: "gmgn",
    name: "Paid",
    symbol: "PAID",
    imageUrl: "/dalpha-mark.svg",
    priceUsd: 0.016815209,
    marketCapUsd: 16188580.672506029,
    liquidityUsd: 1055032.189,
    volume24hUsd: 18326184.98,
    holderCount: 34380,
    top10Percent: 15.77,
    launchpad: "pump",
    websiteUrl: "https://orbit.example/",
    twitterUrl: "https://social.example/Orbit Labs",
    telegramUrl: "https://social.example/Orbit Labsapp",
  },
  chart: { availability: "paused", reason: "local_review_fixture", flow: [], context: [] },
  socialMarkers: collection([]),
  evidence: {
    contract: "public_token_evidence_v1",
    availability: "available",
    identity: { name: "Paid", symbol: "PAID", chainRef: "solana:mainnet" },
    summary: {
      mentions: 0,
      authors: 0,
      authorHandles: [],
      brainReferences: 0,
      onchainEvents: 0,
      evidenceStatus: "local-project-review-only",
    },
    situationAssessment: null,
    signalHistory: [],
    callPerformance: null,
    appCalls: [],
    timeline: [],
    onchainTimeline: [],
    dataAsOf: "2026-09-20T09:40:08.952983+00:00",
    sources: [{ source: "isolated-project-profile", dataAsOf: "2026-09-20T09:40:08.952983+00:00", freshness: "captured" }],
  },
  signalChart: null,
  holders: { availability: "paused", summary: {}, holders: [] },
  projectBrief: structuredClone(paidProjectBrief),
  research: {
    projectBrief: structuredClone(paidProjectBrief),
    publishedSignals: [],
    situationAssessment: null,
    metrics: { publishedReports: 0, brainReferences: 0 },
  },
  sources: [
    { source: "isolated-forced-xai-profile", dataAsOf: "2026-09-20T09:40:08.952983+00:00", freshness: "captured" },
    { source: "gmgn-token-snapshot", dataAsOf: "2026-09-20T09:45:00+00:00", freshness: "captured" },
  ],
};

const account = {
  contract: "public_account_dossier_v1",
  schemaVersion: 1,
  availability: "available",
  state: { coverage: "measured", freshness: "fresh" },
  entity: { kind: "account", handle: "alice" },
  profile: {
    displayName: "Alice Research",
    bio: "Exact-contract researcher following source breadth and market outcomes.",
    followers: 18420,
    following: 312,
    postsObserved: 148,
    verified: true,
    verifiedType: "blue",
    sourceUrl: "https://social.example/alice",
    links: [],
  },
  reputation: {
    state: "measured",
    reliability: 0.74,
    callQuality: 0.71,
    warningQuality: 0.62,
    behaviouralRisk: 0.18,
    eligibleCalls: 6,
    dataAsOf: now,
  },
  participantProfile: {
    roles: ["researcher"],
    archetypes: ["early_discoverer"],
    dimensions: { earliness: 0.77, market_impact: 0.64, farm_risk: 0.12 },
    sample: { outcomeCoverage: 0.83 },
  },
  walletIdentity: {
    state: "linked",
    count: 2,
    items: [{
      chainRef: "solana:mainnet",
      address: walletAddress,
      href: `/wallets/solana-mainnet/${walletAddress}`,
      label: "KOL wallet",
      association: "registry_confirmed",
      roles: ["kol"],
      linkedAt: now,
      observationCount: 0,
      evidencePackCount: 0,
      lastObservedAt: null,
    }, {
      chainRef: "solana:mainnet",
      address: "7zZpuu2YREvL3GmtLhMjAC8p9nea1BDZyDXyoZ75b7yA",
      href: "/wallets/solana-mainnet/7zZpuu2YREvL3GmtLhMjAC8p9nea1BDZyDXyoZ75b7yA",
      label: "Dev wallet",
      association: "registry_confirmed",
      roles: ["dev"],
      linkedAt: now,
      observationCount: 0,
      evidencePackCount: 0,
      lastObservedAt: null,
    }],
  },
  measuredCalls: [{
    signalId: "alice-call-1",
    eventAt: "2026-08-09T06:30:00+00:00",
    marketStatus: "measured",
    horizon: "24h",
    source: { actorKey: "x:alice", handle: "alice", displayName: "Alice Research", platform: "x", sourceUrl: "https://social.example/alice/status/201", rank: 1 },
    asset: { chainRef: "solana:mainnet", mint, ticker: "DALPHA", name: "DALPHA", identityStatus: "resolved" },
    evidence: { text: "$DALPHA exact-contract call entered before independent confirmation." },
    media: mediaFixture,
    outcome: { status: "evaluated", calledMarketCapUsd: 509000, peakMarketCapUsd: 543000, currentMarketCapUsd: 359000, peakMultiple: 1.067, currentMultiple: 0.7051, marketAt: now },
    caller: { firstAt: "2026-08-09T06:30:00+00:00", firstCapUsd: 509000, peakFromFirst: 1.067, totalPosts: 2, history: [] },
  }, {
    signalId: "alice-call-2",
    eventAt: "2026-08-08T04:15:00+00:00",
    marketStatus: "measured",
    horizon: "24h",
    source: { actorKey: "x:alice", handle: "alice", displayName: "Alice Research", platform: "x", sourceUrl: "https://social.example/alice/status/199", rank: 2 },
    asset: { chainRef: "solana:mainnet", mint: "53BKLQCkE5CojVqokUuXyJ6BqVvtApZ7A7iyZBeDo4uY", ticker: "SECOND", name: "Second measured call", identityStatus: "resolved" },
    evidence: { text: "$SECOND remained below its first-call baseline." },
    outcome: { status: "evaluated", calledMarketCapUsd: 210000, peakMarketCapUsd: 210000, currentMarketCapUsd: 168000, peakMultiple: 1, currentMultiple: 0.8, marketAt: now },
    caller: { firstAt: "2026-08-08T04:15:00+00:00", firstCapUsd: 210000, peakFromFirst: 1, totalPosts: 1, history: [] },
  }],
  recentPosts: [{
    id: "201",
    createdAt: now,
    text: "$DALPHA is moving with independent confirmation.",
    sourceUrl: "https://social.example/alice/status/201",
    interactionType: "original",
    metrics: { likes: 7, replies: 2, reposts: 1, quotes: 1, views: 420 },
    tickers: ["DALPHA"],
    mints: [mint],
    media: mediaFixture,
  }],
  activityFilter: "all",
  activityPagination: { page: 1, pageSize: 20, totalItems: 45, totalPages: 3 },
  activityStreams: { social: { availability: "available", count: 45 }, onchain: { availability: "paused", count: 0, items: [] } },
  publishedSignals: [],
  sources: [{ source: "reviewed_account_projection", dataAsOf: now, freshness: "fresh" }],
};

function accountForRequest(url) {
  const payload = structuredClone(account);
  const activityFilter = url.searchParams.get("activity") === "calls" ? "calls" : "all";
  const requestedPage = Number.parseInt(url.searchParams.get("activityPage") ?? "1", 10);
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const pageSize = 20;
  const totalItems = activityFilter === "calls" ? 1 : 45;
  payload.activityFilter = activityFilter;
  payload.activityPagination = {
    page,
    pageSize,
    totalItems,
    totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
  };
  payload.activityStreams.social.count = totalItems;
  if (process.env.LOCAL_REVIEW_PUBLIC_PORT) {
    payload.measuredCalls = structuredClone(reviewCalls);
    payload.callPagination = { page: 1, pageSize: 20, totalItems: 3, totalPages: 1, historyTotalItems: reviewCalls.length };
    payload.reputation = { ...payload.reputation, sourceScore: 81.4, observedCalls: 5, observedMentions: 11, measuredCalls: 4, eligibleCalls: 4, meaningfulHitRate: 0.75, meaningfulHitThreshold: 1.5 };
    const posts = reviewCalls.map((call, index) => ({
      id: String(201 + index), createdAt: call.eventAt, text: call.evidence.text,
      sourceUrl: call.source.sourceUrl, interactionType: "original",
      metrics: { likes: [48, 27, 16, 3, 1][index], replies: [9, 4, 2, 1, 0][index], reposts: [12, 6, 3, 0, 0][index], quotes: 1, views: [4200, 2800, 1600, 540, 180][index] },
      tickers: [call.asset.ticker], mints: [call.asset.mint], media: index === 0 ? mediaFixture : [],
    }));
    posts.push({ id: "209", createdAt: currentPostAt, text: "Comparing source posts and separating original research from repeated commentary.", sourceUrl: "https://social.example/alice/status/209", interactionType: "original", metrics: { likes: 8, replies: 2, reposts: 0, quotes: 0, views: 620 }, tickers: [], mints: [], media: [] });
    const activity = activityFilter === "calls" ? posts.filter((post) => post.mints.length) : posts;
    payload.recentPosts = activity.slice((page - 1) * pageSize, page * pageSize);
    payload.activityPagination = { page, pageSize, totalItems: activity.length, totalPages: Math.max(1, Math.ceil(activity.length / pageSize)) };
    payload.activityStreams.social.count = activity.length;
  }
  return payload;
}

// Connected local specimens share exact identities and the same call measurements.
// Legacy Feed/e2e cases above keep their original samples.
const reviewCalls = [reviewAssets[0], reviewAssets[1], reviewAssets[2], reviewAssets[4], reviewAssets[5]].map((asset, index) => {
  const firstCap = [120000, 80000, 24000000, 210000, null][index];
  const peak = [3.2, 2.6, 1.8, 1, null][index];
  const current = [2.4, 1.7, 1.15, 0.8, null][index];
  const eventAt = new Date(Date.parse(currentPostAt) - (index + 1) * 6 * 3_600_000).toISOString();
  const touchKey = `alice-review-touch-${index + 1}`;
  return {
    ...structuredClone(account.measuredCalls[0]),
    signalId: `alice-review-call-${index + 1}`, eventAt,
    marketStatus: firstCap === null ? "unavailable" : "measured",
    source: { actorKey: "x:alice", handle: "alice", displayName: "Alice Research", platform: "x", sourceUrl: `https://social.example/alice/status/${201 + index}`, rank: index + 1 },
    asset: { chainRef: "solana:mainnet", ...asset, identityStatus: "resolved" },
    evidence: { text: ["$DALPHA: watching the exact contract as a second account joins the conversation.", "$PAID: the launch discussion is broadening beyond the original account.", "$CEDAR: attention is returning, with liquidity still worth watching.", "$SECOND: attention has cooled and the latest market value is below the first call.", "$ORBIT: an early exact-contract mention; there is no measured outcome yet."][index] },
    media: index === 0 ? mediaFixture : [],
    call: { sourceCallKey: `x:alice:solana:mainnet:${asset.mint}`, touchKey, firstTouchKey: touchKey, firstSourceUrl: `https://social.example/alice/status/${201 + index}`, episodeKey: `episode:${asset.mint}`, touchRole: "first_actionable", mentionOrdinal: 1, mentionCount: [4, 3, 2, 1, 1][index], marketAtThisPostUsd: firstCap },
    outcome: { status: firstCap === null ? "unrated" : "evaluated", calledMarketCapUsd: firstCap, peakMarketCapUsd: firstCap === null ? null : firstCap * peak, currentMarketCapUsd: firstCap === null ? null : firstCap * current, peakMultiple: peak, currentMultiple: current, marketAt: firstCap === null ? null : currentPostAt },
    caller: { firstAt: eventAt, firstCapUsd: firstCap, peakFromFirst: peak, totalPosts: [4, 3, 2, 1, 1][index], history: [] },
  };
});

function reviewToken(payload, exactMint) {
  const asset = reviewAssets.find((item) => item.mint === exactMint);
  if (!asset) return payload;
  const result = structuredClone(payload);
  result.entity.mint = exactMint;
  result.identity.name = asset.name;
  result.identity.symbol = asset.ticker;
  result.evidence.identity = { name: asset.name, symbol: asset.ticker };
  result.dataAsOf = currentPostAt;
  result.evidence.dataAsOf = currentPostAt;
  result.sources = [{ source: "playwright-fixture", dataAsOf: currentPostAt, freshness: "fresh" }];
  result.evidence.sources = structuredClone(result.sources);
  const call = reviewCalls.find((item) => item.asset.mint === exactMint);
  if (call) {
    const outcome = call.outcome;
    result.evidence.callPerformance = {
      firstObservedHandle: call.source.handle, firstObservedAt: call.eventAt,
      firstObservedMarketCapUsd: outcome.calledMarketCapUsd,
      currentMarketCapUsd: outcome.currentMarketCapUsd, athMarketCapUsd: outcome.peakMarketCapUsd,
      currentMultiple: outcome.currentMultiple, peakMultiple: outcome.peakMultiple,
      liquidityUsd: outcome.calledMarketCapUsd === null ? null : outcome.calledMarketCapUsd * .08,
      holderCount: outcome.calledMarketCapUsd === null ? null : [820, 450, 138079, 120][reviewCalls.indexOf(call)],
    };
    result.market = { ...result.market, name: asset.name, symbol: asset.ticker, marketCapUsd: outcome.currentMarketCapUsd, liquidityUsd: result.evidence.callPerformance.liquidityUsd, holderCount: result.evidence.callPerformance.holderCount };
    result.evidence.timeline = [{ ...(exactMint === mint ? structuredClone(call) : {}), key: call.signalId, platform: "x", handle: "alice", eventAt: call.eventAt, text: call.evidence.text, sourceUrl: call.source.sourceUrl, engagement: 48, media: call.media }];
    result.evidence.summary = { ...result.evidence.summary, mentions: call.call.mentionCount, authors: 1, authorHandles: ["alice"] };
  } else {
    result.evidence.callPerformance = null;
    result.evidence.timeline = [];
    result.evidence.summary = { ...result.evidence.summary, mentions: 0, authors: 0, authorHandles: [] };
  }
  return result;
}

const feedOriginal = {
  ...account.measuredCalls[0],
  feedItemId: "fixture-feed-original",
  feedKind: "measured_call",
  publishedAt: "2026-08-09T06:30:00+00:00",
  outcomeStatus: "evaluated",
  marketStatus: "measured",
  signal: { intent: "original", tone: "positive", claimMode: "assertion" },
  postContext: { kind: "original", parent: null },
  call: {
    sourceCallKey: `x:alice:solana:mainnet:${mint}`,
    touchKey: "alice-touch-1",
    episodeKey: `episode:${mint}`,
    firstTouchKey: "alice-touch-1",
    firstSourceUrl: "https://social.example/alice/status/201",
    touchRole: "first_actionable",
    mentionOrdinal: 1,
    mentionCount: 3,
    marketAtThisPostUsd: 120000,
  },
  episodeContext: {
    firstEventAt: "2026-08-09T06:30:00+00:00",
    actorTouchCount: 3,
    actorTouchOrdinal: 1,
    independentActorCount: 3,
    totalTouchCount: 5,
    otherSources: [
      { actorKey: "x:bob", handle: "bob", displayName: "Bob Signals", platform: "x", postCount: 1 },
      { actorKey: "x:chainbrief", handle: "chainbrief", displayName: "Chain Brief", platform: "x", postCount: 1 },
    ],
  },
};

const feedReply = {
  ...feedOriginal,
  signalId: "alice-call-reply",
  feedItemId: "fixture-feed-reply",
  eventAt: "2026-08-09T07:10:00+00:00",
  publishedAt: "2026-08-09T07:10:00+00:00",
  sourceUrl: "https://social.example/chainbrief/status/301",
  source: { actorKey: "x:chainbrief", handle: "chainbrief", displayName: "Chain Brief", platform: "x", sourceUrl: "https://social.example/chainbrief/status/301" },
  evidence: { text: "The product evidence is now visible. Same exact contract; this reply adds confirmation without resetting the first-call baseline. $DALPHA" },
  signal: { intent: "reply", tone: "positive", claimMode: "confirmation" },
  postContext: {
    kind: "reply",
    parent: {
      availability: "available",
      postId: "201",
      handle: "alice",
      displayName: "Alice Research",
      text: "$DALPHA exact-contract call entered before independent confirmation.",
      eventAt: "2026-08-09T06:30:00+00:00",
      sourceUrl: "https://social.example/alice/status/201",
    },
  },
  call: {
    ...feedOriginal.call,
    touchKey: "chainbrief-touch-1",
    touchRole: "independent_confirmation",
    mentionOrdinal: 1,
    marketAtThisPostUsd: 168000,
  },
};

const feedFollowUp = {
  ...feedOriginal,
  signalId: "alice-call-follow-up",
  feedItemId: "fixture-feed-follow-up",
  feedKind: "follow_up_call",
  eventAt: now,
  publishedAt: now,
  sourceUrl: "https://social.example/alice/status/401",
  source: { ...feedOriginal.source, sourceUrl: "https://social.example/alice/status/401" },
  evidence: { text: "$DALPHA keeps shipping while attention is still early. Same thesis, stronger distribution and the same confirmed contract." },
  signal: { intent: "follow_up", tone: "positive", claimMode: "reaffirmation" },
  postContext: { kind: "follow_up", parent: null },
  call: {
    ...feedOriginal.call,
    touchKey: "alice-touch-3",
    touchRole: "reaffirmation",
    mentionOrdinal: 3,
    marketAtThisPostUsd: 250000,
  },
};

const feed = {
  ...collection([feedFollowUp, feedReply, feedOriginal]),
  pagination: { nextCursor: null, hasMore: false },
  stats: {
    total: 7,
    last24h: 7,
    byAnatomy: { social_signal: 3, cognitive_update: 2, source_convergence: 1, attention_field: 0, alpha_thread: 0, published_research: 1 },
  },
};

// Screenshot-derived, local-only selected-card specimens for visual review.
const selectedCardReview = {
  ...collection([
    { feedItemId: "review-coin", anatomyKind: "coin_thread", eventAt: currentPostAt,
      object: { kind: "token", key: paidMint, chainRef: "solana:mainnet", ticker: "ELON", imageUrl: "/chain-marks/solana.svg" },
      coinThread: { sourceText: `The chances of solana:${paidMint} may be low, but they are not zero. $ELON has another independent source.`,
        market: { dataAsOf: currentPostAt, marketCapUsd: 1180000, holderCount: 8739, bundlerWallets: 1000 },
        callers: ["demo_rey", "demo_aiko", "demo_mira", "demo_finn", "demo_lev"].map((handle, index) => ({
          actorKey: `x:${handle}`, handle, firstAt: new Date(Date.now() - (5 - index) * 3600_000).toISOString(),
          calledMarketCapUsd: [3040000, 829300, 946900, 1180000, 3850000][index],
          imageUrl: "/chain-marks/solana.svg",
        })) },
    },
    { feedItemId: "review-growth", anatomyKind: "attention_growth", eventAt: currentPostAt,
      object: { kind: "token", key: paidMint, chainRef: "solana:mainnet", ticker: "PAID", imageUrl: "/chain-marks/solana.svg" },
      attentionGrowth: { previousIndependentAuthors: 3, currentIndependentAuthors: 4, newIndependentAuthors: 1 },
      evidence: { sources: ["demo_rey", "demo_sora", "demo_lev", "demo_nova"].map((handle) => ({ handle, imageUrl: "/chain-marks/solana.svg" })),
        recentMentions: [{ handle: "demo_rey", sourceUrl: "https://social.example/demo_rey/status/1", summary: "E/acc is rising around $PAID; independent launch posts are appearing." }] },
    },
    { feedItemId: "review-state", anatomyKind: "state_ladder", eventAt: currentPostAt,
      object: { kind: "token", key: paidMint, chainRef: "solana:mainnet", ticker: "YAP", imageUrl: "/chain-marks/solana.svg" },
      stateTransition: { previous: "WATCH", current: "HEATING", signalKind: "independent_confirmation" },
      sourceUrl: "https://social.example/demo_rey/status/2", summary: "Another independent account mentioned the same exact asset." },
    { feedItemId: "review-digest", anatomyKind: "first_calls_digest", eventAt: currentPostAt,
      firstCallsDigest: { calls: [
        { touchKey: "a", handle: "demo_iris", ticker: "CURATED", mint: paidMint, chainRef: "solana:mainnet", currentMultiple: 1.37, measuredAt: currentPostAt, eventAt: currentPostAt, imageUrl: "/chain-marks/solana.svg", tokenImageUrl: "/chain-marks/solana.svg" },
        { touchKey: "b", handle: "demo_kai", ticker: "BLACKCAT", mint: ansemMint, chainRef: "solana:mainnet", currentMultiple: 2.16, measuredAt: currentPostAt, eventAt: currentPostAt, imageUrl: "/chain-marks/solana.svg" },
        { touchKey: "c", handle: "demo_lina", ticker: "SAPLING", mint, chainRef: "solana:mainnet", currentMultiple: 0.54, measuredAt: currentPostAt, eventAt: currentPostAt },
      ] },
    },
    feedOriginal,
  ]),
  dataAsOf: currentPostAt,
  generatedAt: currentPostAt,
  pagination: { nextCursor: null, hasMore: false },
  stats: { total: 5, last24h: 5, byAnatomy: { coin_thread: 1, attention_growth: 1, state_ladder: 1, first_calls_digest: 1, social_signal: 1 } },
};

function connectedReviewFeed(url) {
  if (url.searchParams.get("scope") === "dalpha") return feedForRequest(url);
  const payload = structuredClone(selectedCardReview);
  payload.items.push(
    { ...feedReply, media: [], evidence: { text: "Local sample · " + feedReply.evidence.text } },
    { ...feedFollowUp, media: [], evidence: { text: "Local sample · " + feedFollowUp.evidence.text } },
    {
      ...feedOriginal, signalId: "sample-gaining-call", feedItemId: "sample-gaining-call", media: [],
      evidence: { text: "Local sample · an original call with a measured gain and no attached media. $DALPHA" },
      outcome: { ...feedOriginal.outcome, peakMarketCapUsd: 916200, currentMarketCapUsd: 763500, peakMultiple: 1.8, currentMultiple: 1.5 },
    },
    {
      ...feedOriginal, signalId: "sample-pending-call", feedItemId: "sample-pending-call", media: [],
      evidence: { text: "Local sample · the first call is recorded; its later market measurement is still pending. $DALPHA" },
      marketStatus: "tracking", outcomeStatus: "pending", caller: null, episodeContext: null,
      outcome: { status: "pending", calledMarketCapUsd: 509000, currentMarketCapUsd: null, peakMarketCapUsd: null, currentMultiple: null, peakMultiple: null, marketAt: null },
    },
  );
  payload.stats.total = payload.items.length;
  payload.stats.byAnatomy.social_signal = 5;
  payload.stats.last24h = 4;
  return payload;
}

function feedForRequest(url) {
  if (url.searchParams.get("scope") !== "dalpha") return structuredClone(feed);
  const items = [feedFollowUp, feedReply, feedOriginal];
  return {
    ...collection(items),
    filters: { scope: "dalpha", objectKind: "token", objectKey: mint },
    pagination: { nextCursor: null, hasMore: false },
    rewardProgram: { mint, ticker: "DALPHA", displayName: "DALPHA" },
    stats: {
      total: items.length,
      last24h: items.length,
      byAnatomy: { social_signal: items.length },
    },
  };
}

const leaderboard = {
  ...collection([
    { rank: 1, actorKey: "x:alice", handle: "alice", displayName: "Alice Research", primaryRole: "researcher", sourceScore: 81.4, bestMultiple: 3, firstTouchRate: 0.78, observedCalls: 9, eligibleCalls: 6, measuredCalls: 5, scoreEligibleCalls: 5, meaningfulHitRate: 0.6, winRate: 0.8 },
    { rank: 2, actorKey: "x:bob", handle: "bob", displayName: "Bob Signals", primaryRole: "caller", sourceScore: 74.2, bestMultiple: 2.2, firstTouchRate: 0.62, observedCalls: 7, eligibleCalls: 5, measuredCalls: 4, scoreEligibleCalls: 4, meaningfulHitRate: 0.5, winRate: 0.75 },
    { rank: 3, actorKey: "x:builder", handle: "builder", displayName: "Protocol Builder", primaryRole: "developer", sourceScore: 68.8, bestMultiple: 1.7, firstTouchRate: 0.51, observedCalls: 5, eligibleCalls: 4, measuredCalls: 3, scoreEligibleCalls: 3, meaningfulHitRate: 0.33, winRate: 0.67 },
    { rank: null, actorKey: "x:newcaller", handle: "newcaller", displayName: "New Caller", primaryRole: "caller", sourceScore: null, bestMultiple: null, firstTouchRate: null, observedCalls: 1, eligibleCalls: 1, measuredCalls: 0, scoreEligibleCalls: 0, meaningfulHitRate: null, winRate: null },
  ]),
  windowDays: 30,
  metrics: { monitoredSources: 42, eligibleCalls: 15, evaluatedCalls: 12, callerSources: 4, fullyRatedSources: 3, rankedSources: 3, rankingWindow: "30d" },
  pagination: { page: 1, pageSize: 20, totalItems: 4, totalPages: 1 },
};

const ticker = {
  contract: "public_ticker_dossier_v1",
  schemaVersion: 1,
  availability: "available",
  state: { coverage: "resolved", freshness: "fresh" },
  entity: { kind: "ticker", ticker: "DALPHA" },
  resolution: {
    state: "ambiguous",
    candidateCount: 2,
    candidates: [
      { chainRef: "solana:mainnet", mint, name: "DALPHA", symbol: "DALPHA", confidence: 0.96, evidenceCount: 8, dataAsOf: now, pvpRank: 1, marketJourney: { current_market_cap_usd: 250000, current_multiple_from_first_observed: 2.08, liquidity_usd: 48000, holder_count: 810 } },
      { chainRef: "solana:mainnet", mint: alternateMint, name: "DALPHA Legacy", symbol: "DALPHA", confidence: 0.71, evidenceCount: 3, dataAsOf: "2026-08-09T07:00:00+00:00", pvpRank: 2, marketJourney: { current_market_cap_usd: 72000, current_multiple_from_first_observed: 0.82, liquidity_usd: 12000, holder_count: 230 } },
    ],
  },
  pvp: { state: "ranked", leaderMint: mint, leaderScore: 0.88, rankingVersion: "fixture-v1" },
  publishedSignals: [agentConclusion({
    insightId: "ticker-conclusion-1",
    object: { kind: "ticker", key: "DALPHA" },
    title: "Ticker ambiguity remains bounded",
  })],
  sources: [{ source: "resolved_social_evidence", dataAsOf: now, freshness: "fresh" }],
};

const wallet = {
  contract: "public_wallet_profile_v1",
  schemaVersion: 1,
  availability: "available",
  available: true,
  dataAsOf: now,
  state: { coverage: "measured", freshness: "fresh" },
  identity: { label: "Alice Smart Wallet", handle: "alice", labels: ["smart_money", "kol"], state: "confirmed" },
  account: { handle: "alice", displayName: "Alice Research", href: "/accounts/alice", sourceUrl: "https://social.example/alice" },
  score: { final: 81, quality: 77, trading: 84, capital: 72, activity: 79, confidence: 86, reputation: 75 },
  performance: { pnl: 1.42, realized: 18400, winrate: 0.64, tokenCount: 28 },
  flow: { tradeCount: 126, buyCount: 72, sellCount: 54, buySol: 840, sellSol: 760 },
  passport: { solBalance: 145.2, stableUsd: 8200, tokenAccounts: 19, checkedAt: now },
  activity: { timesSeen: 44, firstSeenAt: "2026-06-01T00:00:00+00:00", lastSeenAt: now },
  agentEvidence: { available: true, evidencePackCount: 5, observationCount: 12, conclusionCount: 1, firstObservedAt: "2026-06-01T00:00:00+00:00", lastObservedAt: now },
  publishedSignals: [agentConclusion({
    insightId: "wallet-conclusion-1",
    object: { kind: "wallet", key: walletAddress },
    title: "Wallet participation broadened",
  })],
  links: { solscan: `https://solscan.io/account/${walletAddress}`, gmgn: `https://gmgn.ai/sol/address/${walletAddress}` },
  sources: [{ source: "wallet_profile_projection", dataAsOf: now, freshness: "fresh" }],
};

const walletDirectory = {
  contract: "public_wallet_directory_v2",
  schemaVersion: 2,
  availability: "available",
  dataAsOf: now,
  directoryScope: "pf_wallet_universe",
  metrics: {
    observedWallets: 2116000,
    labeledWallets: 1270000,
    indexedWallets: 373,
    evidencePacks: 5,
  },
  profileCoverage: { count: 1 },
  pagination: {
    page: 1,
    pageSize: 50,
    totalItems: null,
    totalPages: null,
    countMode: "not_counted",
    hasPrevious: false,
    hasNext: false,
    nextCursor: null,
    previousCursor: null,
  },
  items: [{
    address: walletAddress,
    chainRef: "solana:mainnet",
    label: "Alice Smart Wallet",
    handle: "alice",
    evidencePackCount: 5,
    account: {
      handle: "alice",
      displayName: "Alice Research",
      href: "/accounts/alice",
      profileState: "measured",
    },
    profile: {
      identity: {
        label: "Alice Smart Wallet",
        handle: "alice",
        labels: ["smart_money", "kol"],
        association: "reviewed",
      },
      score: { final: 81, quality: 77 },
      performance: { pnl: 1.42, winrate: 0.64 },
    },
  }],
};

const reviewWallets = [
  [walletAddress, "Alice Smart Wallet", "alice", ["smart_money", "kol"], 81, 77, 1.42, .64, 28, 18400],
  ["4FhQoT966tfA76FuSeqVmmyFRXJDhwj9Hfh1QvkSDqEy", "Bob Momentum", "bob", ["smart_money"], 74, 69, .86, .58, 19, 8200],
  ["8HGKc9u1vZ3q5pKsQ8q5f1qUKhf1xARhsKYjw243Q1x1", "Protocol Builder", "builder", ["dev"], 68, 72, -.24, .42, 12, -3100],
  ["4DJ3a4XGWeUkPeBsCGL9WWH7uXDLjZJRQvL91mthKbfv", "Early Accumulator", "demo_rey", ["early_buyer", "whale"], 63, 58, 0, .5, 8, 0],
  ["9b1h82Hz2fbSJbtA2cTqcJA8vy2JHBZutxFs3uS25fTF", "Independent Observer", "", ["smart_money"], 56, 61, -.61, .28, 25, -17400],
  ["2t8qDC2tqBicqJyVvbU7j7S2G6eHFZByuPz16Zvm4smF", "New Caller Wallet", "newcaller", [], null, null, null, null, 0, null],
].map(([address, label, handle, labels, final, quality, pnl, winrate, tokenCount, realized], index) => {
  const profile = structuredClone(wallet);
  profile.identity = { label, handle, labels, state: handle ? "confirmed" : "observed", association: handle ? "reviewed" : null };
  profile.account = handle ? { handle, displayName: ["Alice Research", "Bob Signals", "Protocol Builder", "Rey Research", "", "New Caller"][index], href: `/accounts/${handle}`, sourceUrl: `https://social.example/${handle}`, profileState: "measured" } : {};
  profile.score = { ...profile.score, final, quality };
  profile.performance = { pnl, realized, winrate, tokenCount };
  profile.dataAsOf = currentPostAt;
  profile.activity.lastSeenAt = currentPostAt;
  profile.agentEvidence.lastObservedAt = currentPostAt;
  profile.sources = [{ source: "playwright-fixture", dataAsOf: currentPostAt, freshness: "fresh" }];
  profile.state.coverage = tokenCount ? "measured" : "partial";
  profile.available = tokenCount > 0;
  profile.flow = { tradeCount: [126, 74, 42, 20, 96, 0][index], buyCount: [72, 41, 23, 10, 35, 0][index], sellCount: [54, 33, 19, 10, 61, 0][index], buySol: [840, 280, 96, 52, 470, 0][index], sellSol: [760, 210, 122, 52, 740, 0][index] };
  profile.passport = { solBalance: [145.2, 48.6, 16.8, 320, 8.2, 1.4][index], stableUsd: [8200, 1900, 780, 12400, 250, 0][index], tokenAccounts: [19, 12, 8, 4, 15, 0][index], checkedAt: currentPostAt };
  profile.agentEvidence = { ...profile.agentEvidence, evidencePackCount: [5, 4, 3, 2, 2, 0][index], observationCount: [12, 9, 7, 5, 4, 1][index], conclusionCount: index === 0 ? 1 : 0 };
  profile.publishedSignals = index === 0 ? profile.publishedSignals : [];
  profile.links = { solscan: `https://solscan.io/account/${address}`, gmgn: `https://gmgn.ai/sol/address/${address}` };
  return { address, profile };
});
function reviewWalletDirectory(url) {
  const query = (url.searchParams.get("q") || "").trim().replace(/^@/, "").toLowerCase();
  const matches = reviewWallets.filter(({ address, profile }) => `${address} ${profile.identity.label} ${profile.identity.handle} ${profile.identity.labels.join(" ")}`.toLowerCase().includes(query));
  const pageSize = Math.max(1, Math.min(50, Number(url.searchParams.get("pageSize")) || 50));
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.max(1, Math.min(totalPages, Number(url.searchParams.get("page")) || 1));
  const items = matches.slice((page - 1) * pageSize, page * pageSize).map(({ address, profile }) => ({ address, chainRef: "solana:mainnet", label: profile.identity.label, handle: profile.identity.handle, evidencePackCount: profile.agentEvidence.evidencePackCount, account: profile.account, profile: { identity: profile.identity, score: profile.score, performance: profile.performance } }));
  return { ...structuredClone(walletDirectory), dataAsOf: currentPostAt, items, query,
    profileCoverage: { count: items.filter((item) => item.profile.performance.tokenCount > 0).length },
    pagination: { page, pageSize, totalItems: matches.length, totalPages, countMode: "snapshot", hasPrevious: page > 1, hasNext: page < totalPages, nextCursor: null, previousCursor: null },
  };
}

const overview = {
  schema_version: "public_overview_v1",
  generated_at: now,
  data_through: now,
  state: { coverage: "live", freshness: "fresh", reason: null },
  coverage: {
    accounts_covered: 42,
    accounts_live: 38,
    posts_processed_total: 1200,
    posts_processed_window: 64,
    tokens_resolved_total: 91,
    tokens_new_window: 7,
    wallets_indexed: 340,
    published_signals_total: 18,
    published_signals_window: 2,
  },
  brain_proof: { knowledge_entities: 600, verified_relationships: 88, memory_episodes: 31, updated_at: now },
  activity_series: Array.from({ length: 14 }, (_, index) => ({ date: activityDay(index), accounts: 30 + index, posts: 900 + index * 20, tokens: 70 + index, relationships: 60 + index, signals: 5 + index })),
  daily_activity_series: Array.from({ length: 14 }, (_, index) => ({ date: activityDay(index), accounts: 1, posts: 20, tokens: 1, relationships: 1, signals: 1 })),
  source_manifest: [{ source_type: "playwright_fixture", data_through: now }],
};

// Local-only research specimens: do not infer live assessments from these examples.
const researchQuiet = "The fresh semantic pass found no material event, subject or independent convergence requiring deep context; no reducer provider call was admitted.";
const researchEntry = (id, summary, extras = {}) => ({
  slug: `brain-window-${id}`, entryNumber: id, entryType: "automatic_brain_window",
  cycle: { startAt: new Date(Date.parse("2026-09-08T01:45:00Z") - id * 300_000).toISOString(), endAt: new Date(Date.parse("2026-09-08T01:50:00Z") - id * 300_000).toISOString() },
  interpretation: { summary }, summary,
  metrics: { evidenceItems: 2, independentEvidence: 1 },
  handles: [{ role: "source", handle: "example_researcher" }], entities: [], observations: [], ...extras,
});
const researchJournal = collection([
  researchEntry(1, "Two independent launch announcements now name the same project. The stored evidence does not establish whether either launch has occurred.", { interpretation: { summary: "Two independent launch announcements now name the same project. The stored evidence does not establish whether either launch has occurred.", changeFromPrior: "A second source named the project after the first announcement." }, metrics: { independentEvidence: 2 } }),
  researchEntry(2, researchQuiet), researchEntry(3, researchQuiet),
  researchEntry(4, "", { observations: [{ summary: "example_researcher RECOMMENDS project_builder" }] }),
  researchEntry(5, ""),
]);
const researchStories = collection([
  { storyId: "specimen-ready", slug: "specimen-ready", title: "A second source names the launch", summary: "Two source announcements name the same project; completion of the launch remains unverified.", visibility: "protected_preview", synthesis: { qualityReady: true, status: "done" }, state: "forming", root: { type: "project" }, social: { independent_source_count: 2 }, whyNow: ["A second source has added an announcement."], dataAsOf: "2026-09-08T01:45:00Z" },
  { storyId: "specimen-pending", slug: "specimen-pending", title: "$EXAMPLE", summary: "Interpretation is not ready for this story version.", visibility: "protected_preview", synthesis: { qualityReady: false, status: "shadow" }, state: "seed", root: { type: "token" }, social: { independent_source_count: 1 }, dataAsOf: "2026-09-08T01:40:00Z" },
]);

researchJournal.dataAsOf = "2026-09-08T01:45:00Z";
researchStories.dataAsOf = "2026-09-08T01:45:00Z";

// Exact local-review destinations; these specimens never stand in for live reads.
const reviewDetails = {
  "/api/public/v1/reports/brain-window-1": {
    ...collection(),
    entry: {
      ...researchJournal.items[0],
      interpretation: { ...researchJournal.items[0].interpretation, summary: "Local design sample · " + researchJournal.items[0].summary },
      metrics: { evidenceItems: 2, independentEvidence: 2 },
      handles: [{ role: "source", handle: "alice" }, { role: "source", handle: "bob" }],
    },
  },
  "/api/public/v1/alpha-stories/specimen-ready": {
    contract: "public_alpha_story_observatory_v3", schemaVersion: 5, availability: "available",
    item: {
      ...researchStories.items[0], title: "A second source names the launch · local sample",
      decision: { tier: "watch" },
      firstObservedAt: "2026-09-08T01:25:00Z",
      episodes: [
        { episodeId: "sample-1", relation: "starts", newObservation: "Alice announces a planned launch.", changedInterpretation: "One announcement supports watching the project.", uncertainty: "Delivery is not independently observed.", observedAt: "2026-09-08T01:25:00Z" },
        { episodeId: "sample-2", relation: "continues", newObservation: "Bob independently names the same project.", changedInterpretation: researchStories.items[0].summary, uncertainty: "The launch remains unverified.", observedAt: "2026-09-08T01:45:00Z" },
      ],
    },
  },
  "/api/public/v1/narratives/ai-agents": {
    ...collection(), contract: "public_narrative_dossier_v1",
    entity: { kind: "narrative", key: "ai-agents", label: "AI agents · local sample" },
    narrativeState: { status: "forming", maturity: 0.64, memberCount: 2 },
    members: [
      { entityType: "mint", entityKey: mint, relationType: "related_asset", confidence: 0.72 },
      { entityType: "handle", entityKey: "alice", relationType: "source_account", confidence: 0.81 },
    ],
    timeline: [
      { eventAt: "2026-09-08T01:25:00Z", state: "seed", attention: 12, momentum: 3 },
      { eventAt: "2026-09-08T01:45:00Z", state: "forming", attention: 24, momentum: 8 },
    ],
  },
  "/api/public/v1/telegram/channels/dalpha_research": {
    ...collection(), contract: "public_telegram_channel_v1",
    channel: { username: "dalpha_research", title: "DALPHA Research · local sample", sourceUrl: "https://social.example/dalpha_research", linkedXAccounts: ["alice"] },
    posts: [{ messageId: 1, publishedAt: now, text: "Local design sample: a DALPHA token call with its exact mint and a measured outcome.", sourceUrl: "https://social.example/dalpha_research/1", calls: [{ mint, ticker: "DALPHA", peakMultiple: 2.4, touchKey: "sample-call-1", role: "first_actionable" }] }],
    pagination: { page: 1, pageSize: 20, totalPages: 1, totalItems: 1 },
  },
};

const researchRef = { authority: "public.tweet", contract: "tweet_v1", object_id: "1234567890123456789", version: "1", known_at: "2026-09-08T01:30:00Z", event_at: "2026-09-08T01:25:00Z" };
const cognitiveRead = (id, series, subject, lead, extra = {}) => ({
  revisionId: id, seriesId: series.repeat(64), revisionSequence: 1,
  supersedesRevisionId: null, revisionReason: "new_evidence", changedFields: ["what_changed"],
  asOf: "2026-09-08T01:35:00Z", recordedAt: "2026-09-08T01:40:00Z", observationsInSelection: 1,
  subjects: [{ subject_id: subject, subject_kind: "project", identity_status: "resolved", subject_version: "v1" }],
  claims: [
    ["non_obvious_connections[0]", lead],
    ["research_posture_reason", "These posts support following the announcement, but they do not independently confirm delivery."],
    ["unknowns[0]", "The source announcements do not establish that the launch is complete. No independent deployment evidence is present in this reading."],
    ["what_to_watch[0]", "An independently observed deployment would strengthen this view. A delay or correction from either source would weaken it."],
    ["competing_explanations[0]", "The second announcement may repeat the same original plan, rather than independently confirm progress."],
    ["what_changed", "Within the 30-minute window ending 2026-09-08T01:35:00Z, the bounded source set contained 2 items."],
  ].map(([field, content], index) => ({ claim_id: `${id}-${index}`, assessment_field_path: field, content,
    display_semantics: field.startsWith("unknowns") ? "unknown" : "inference", fact_refs: ["fixture:announcement-1"], owner_refs: [researchRef] })),
  missingness: [], provenance: { revisionRef: { ...researchRef, authority: "agent_graph.cognitive_assessment_revision", object_id: id },
    assessmentId: `assessment-${id}`, cardId: `card-${id}`, rendererVersion: "research_card_renderer_v2", evidenceViewId: `view-${id}`, policyVersion: "cognitive_consumer_evidence_view_v1" },
  sources: [{ source_ref: researchRef, text: "Local review specimen: the team says its launch is planned for this week. Deployment details will follow." }], sourceAvailability: "available",
  ...extra,
});
const canonicalResearch = [
  cognitiveRead("example-launch-2", "a", "Launch coordination", "Two announcements now point to the same launch plan. That makes the coordination worth following, but neither source establishes that the product has shipped.", { revisionSequence: 2, supersedesRevisionId: "example-launch-1", observationsInSelection: 2 }),
  cognitiveRead("example-network-1", "b", "A new network narrative", "A builder’s update connects the network discussion to an upcoming application. It is an early connection from one source, with adoption still unobserved.", { recordedAt: "2026-09-08T01:20:00Z", asOf: "2026-09-08T01:15:00Z", sources: [], sourceAvailability: "unavailable" }),
  cognitiveRead("example-launch-1", "a", "Launch coordination", "One team has announced a launch plan. The available evidence supports following the announcement; it does not yet establish independent interest or delivery.", { recordedAt: "2026-09-08T00:40:00Z", asOf: "2026-09-08T00:35:00Z" }),
];

const reviewEntityStories = reviewCalls.slice(0, 4).map((call, index) => {
  const asset = call.asset;
  const joinedAt = new Date(Date.parse(call.eventAt) + 45 * 60_000).toISOString();
  const otherHandle = ["bob", "chainbrief", "demo_rey", "builder"][index];
  const admission = [["voices", "peak"], ["voices", "revival"], ["voices"], ["voices", "contradiction"]][index];
  const warning = index === 3;
  return {
    threadId: `coin:${asset.chainRef}:${asset.mint}`,
    coin: { chainRef: asset.chainRef, mint: asset.mint, ticker: asset.ticker, name: asset.name, label: `$${asset.ticker}`, imageUrl: index === 0 ? "/dalpha-mark.svg" : null },
    updatedAt: new Date(Date.parse(currentPostAt) - index * 25 * 60_000).toISOString(),
    admission, lifecycle: ["a second account joined", "came back after a fade", "accounts joined", "cooling"][index],
    lead: { source: "entity_story", text: ["@alice posted $DALPHA before @bob joined. The market later reached 3.2x the first recorded value.", "Attention returned to $PAID after a quiet period. @chainbrief joined the newer discussion.", "@alice and @demo_rey named the same $CEDAR contract in separate posts.", "@builder warned about $SECOND after the first call. Its latest measured value is below that call."][index], connect: warning ? "warning" : null },
    connects: warning ? [{ kind: "warning", text: "@builder raised a liquidity concern after the initial $SECOND post." }] : [],
    chain: [
      { at: call.eventAt, kind: "first", text: `@alice first posted $${asset.ticker}.`, handle: "alice", sourceUrl: call.source.sourceUrl, quote: call.evidence.text },
      { at: joinedAt, kind: warning ? "warning" : index === 1 ? "revival" : "joined", text: warning ? `@${otherHandle} warned about liquidity.` : `@${otherHandle} joined the $${asset.ticker} conversation.`, handle: otherHandle, sourceUrl: `https://social.example/${otherHandle}/status/${310 + index}`, quote: warning ? "Liquidity is thin; watch the downside." : null },
      { at: currentPostAt, kind: warning ? "faded" : "peak", text: warning ? "The latest measured value remained below the first post." : `The highest measured value reached ${call.outcome.peakMultiple.toFixed(1)}x the first post.`, handle: null, sourceUrl: null, quote: null },
    ],
    outcome: { text: `Peak ${call.outcome.peakMultiple.toFixed(1)}x from the first post. Latest measured ${call.outcome.currentMultiple.toFixed(2)}x.`, linked: [] },
    cognitiveLine: index === 0 ? { text: "The second account broadens the conversation; the later market move does not establish why it happened.", revisionId: "review-thought-1", recordedAt: currentPostAt } : null,
    evidence: {
      admission, voices: [{ handles: ["alice"], firstAt: call.eventAt, firstCapUsd: call.outcome.calledMarketCapUsd, posts: call.call.mentionCount, sourceUrl: call.source.sourceUrl }, { handles: [otherHandle], firstAt: joinedAt, firstCapUsd: null, posts: 1, sourceUrl: `https://social.example/${otherHandle}/status/${310 + index}` }],
      projectAccount: null, postsNamingCoin: call.call.mentionCount + 1, postsNotNamingCoin: 0,
      excludedSources: [], sharedTextLeftOut: index === 1 ? { accounts: ["sample_1", "sample_2"], posts: 3 } : null,
      market: { firstCapUsd: call.outcome.calledMarketCapUsd, peakUsd: call.outcome.peakMarketCapUsd, peakAt: currentPostAt, nowUsd: call.outcome.currentMarketCapUsd, nowAt: currentPostAt, nowFrom: "checkpoint", nowIsFresh: true },
      states: warning ? ["forming", "cooling"] : ["forming", "accelerating"], revivals: index === 1 ? 1 : 0,
      warnings: warning ? [{ handle: otherHandle, said: "warned about liquidity in", firstAt: joinedAt, lastAt: joinedAt, confidence: .84 }] : [],
      accountRelations: [], trackRecord: [], brainLog: null, linkedCoins: [],
      sources: [call.source.sourceUrl, `https://social.example/${otherHandle}/status/${310 + index}`],
    },
  };
});
const reviewThoughts = reviewEntityStories.slice(0, 3).map((story, index) => {
  const read = cognitiveRead(`review-thought-${index + 1}`, String(index + 1), story.coin.label, story.lead.text, {
    asOf: story.updatedAt, recordedAt: story.updatedAt, reviewStatus: "not_manually_reviewed",
    subjects: [{ subject_id: `asset:solana:mainnet:${story.coin.mint}`, subject_kind: "asset", identity_status: "resolved", chain_ref: "solana:mainnet", asset_address: story.coin.mint, displayLabel: story.coin.label, imageUrl: story.coin.imageUrl }],
    claims: [], evidence: [], sources: [], marketLine: null,
    readerLead: { text: ["A second account joined the $DALPHA conversation after the first call.", "$PAID returned to the conversation after a quiet period.", "Two accounts named the same $CEDAR contract."][index], source: "headline" },
    thought: {
      reading: { text: ["The broader conversation strengthens the attention read. The market outcome is a separate observation and does not explain the cause.", "A return to discussion is visible, while the renewed attention may still be brief.", "Separate posts widen the source set, but they do not independently prove the project's claims."][index], source: "non_obvious_connections", displaySemantics: "inference" },
      changesView: { text: "The read would weaken if the newer account were repeating the original source without adding evidence.", source: "what_changes_the_view", displaySemantics: "inference" },
      watch: { text: "Watch for another original post and whether attention persists beyond the current window.", source: "what_to_watch", displaySemantics: "inference" },
      uncertain: { text: "The relationship between social attention and the measured market move remains unresolved.", source: "unknowns", displaySemantics: "unknown" },
    },
    evidenceRows: story.evidence.voices.map((voice) => ({ kind: "call_record", actor: { handle: voice.handles[0], imageUrl: null }, text: `@${voice.handles[0]} posted about ${story.coin.label}.`, at: voice.firstAt, count: voice.posts, refs: [{ kind: "post", url: voice.sourceUrl }] })),
  });
  read.provenance.revisionRef.known_at = story.updatedAt;
  return { kind: "thought", entryId: read.revisionId, at: read.recordedAt, link: { kind: "story", threadId: story.threadId, page: 1 }, read };
});
function reviewResearchCollection(url) {
  const stories = url.pathname.endsWith("/stories");
  const candidates = researchMode === "empty" ? [] : stories ? reviewEntityStories : reviewThoughts;
  const pageSize = Math.max(1, Math.min(24, Number(url.searchParams.get("pageSize")) || 12));
  const totalPages = Math.max(1, Math.ceil(candidates.length / pageSize));
  const page = Math.max(1, Math.min(totalPages, Number(url.searchParams.get("page")) || 1));
  return {
    contract: stories ? "protected_alpha_entity_threads_v1" : "protected_research_read_v1",
    view: stories ? "stories" : "journal", selectedAt: currentPostAt, dataAsOf: candidates[0]?.updatedAt || candidates[0]?.at || null,
    ...(stories ? {} : { timeline: "journal_thoughts_v1", lastWrittenAt: reviewThoughts[0].at }),
    coverage: stories ? { from: reviewCalls[3].eventAt, to: currentPostAt, truncated: false, postLimit: 20000, posts: 14, coins: 4, threads: 4 } : { from: reviewCalls[3].eventAt, to: currentPostAt, truncated: false, revisionLimit: 500 },
    pagination: { page, pageSize, totalItems: candidates.length, totalPages },
    items: candidates.slice((page - 1) * pageSize, page * pageSize),
  };
}
function canonicalResearchCollection(url) {
  const [, , , , , view, encodedId] = url.pathname.split("/");
  const id = encodedId ? decodeURIComponent(encodedId) : null;
  let items = canonicalResearch.filter((item) => !id || (view === "journal" ? item.revisionId === id : item.seriesId === id));
  if (view === "threads" && !id) items = items.filter((item, index) => items.findIndex((other) => other.seriesId === item.seriesId) === index);
  const total = items.length;
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const pageSize = Math.max(1, Number(url.searchParams.get("pageSize")) || 12);
  if (!id) items = items.slice((page - 1) * pageSize, page * pageSize);
  return { contract: "protected_research_read_v1", view, selectedAt: "2026-09-08T02:00:00Z", dataAsOf: canonicalResearch[0].recordedAt,
    coverage: { from: "2026-06-10T02:00:00Z", to: "2026-09-08T02:00:00Z", truncated: false, revisionLimit: id ? 100 : 1000 },
    pagination: { page, pageSize, totalItems: total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }, items };
}

const researchEvent = {
  contract: "cognitive_feed_release_v1", eventType: "brain_transition",
  subjectKey: "project:launchpad-rivalry", revisionRef: "fixture:reviewed-revision",
  entity: { kind: "project", key: "launchpad-rivalry" },
  state: { current: "watch" }, metrics: { confidencePct: 64 },
  window: { start: "2026-09-07T08:00:00Z", end: "2026-09-08T08:00:00Z" },
  cardData: {
    what_changed: "Creators are comparing fee incentives across competing launchpads.",
    why_now: "A second round of creator responses followed the announced fee change.",
    attention_shape: "The discussion has broadened, but several posts repeat the same promotional wording.",
    research_posture: "Watch: interest is visible; sustained adoption has not been established.",
    uncertainty: "It is still unclear whether discussion will translate into continued creator activity.",
    what_to_watch: "Look for creators returning after the initial incentive period.",
    invalidation: "The adoption thesis weakens if activity disappears when incentives end."
  }
};
const researchItem = {
  publicationKey: "fixture:reviewed-publication", entityKey: researchEvent.subjectKey,
  entityType: "project", title: "Launchpad incentives are drawing attention; retention remains unproven",
  summary: "The latest discussion points to creator interest, while repeated promotional posts limit the strength of the adoption claim.",
  state: "watch", sourceLane: "cognitive_observation", eventAt: "2026-09-08T08:00:00Z",
  publishedAt: "2026-09-08T09:00:00Z", freshness: "stale", event: researchEvent
};
let researchMode = "populated";
const attentionRadar = (url) => {
  const horizonMinutes = [5, 15, 30].find(value => value === Number(url.searchParams.get("horizon"))) ?? 30;
  return { ...collection([]), horizonMinutes, availableWindows: [5, 15, 30], convergences: [] };
};
const reviewHandles = new Set([
  "alice", "bob", "chainbrief", "demo_rey", "demo_aiko", "demo_mira",
  "demo_finn", "demo_lev", "demo_sora", "demo_nova", "demo_iris",
  "demo_kai", "demo_lina",
]);
for (const handle of ["builder", "newcaller", ...Array.from({ length: 6 }, (_, index) => `sample_${index + 1}`)]) reviewHandles.add(handle);
function reviewLeaderboard(url) {
  const rows = structuredClone(leaderboard.items);
  const alice = rows.find((row) => row.handle === "alice");
  Object.assign(alice, { bestMultiple: 3.2, observedCalls: 5, eligibleCalls: 4, measuredCalls: 4, scoreEligibleCalls: 4, meaningfulHitRate: .75, winRate: .75 });
  for (const handle of reviewHandles) {
    if (rows.some((row) => row.handle === handle)) continue;
    const row = structuredClone(leaderboard.items[(rows.length - 4) % 3]);
    row.rank = rows.length + 1;
    row.actorKey = `x:${handle}`;
    row.handle = handle;
    row.displayName = handle === "sample_1" ? "Independent Research and Protocol Engineering" : `@${handle}`;
    row.sourceScore = Math.max(12, 68 - rows.length * 2.1);
    rows.push(row);
  }
  const query = (url.searchParams.get("q") || "").trim().replace(/^@/, "").toLowerCase();
  const matches = rows.filter((row) => `${row.handle} ${row.displayName}`.toLowerCase().includes(query));
  const pageSize = Math.max(1, Math.min(20, Number(url.searchParams.get("pageSize")) || 20));
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.max(1, Math.min(totalPages, Number(url.searchParams.get("page")) || 1));
  return {
    ...structuredClone(leaderboard), items: matches.slice((page - 1) * pageSize, page * pageSize), query,
    metrics: { ...leaderboard.metrics, callerSources: rows.length, fullyRatedSources: rows.filter((row) => row.sourceScore !== null).length, rankedSources: rows.filter((row) => row.rank !== null).length, eligibleCalls: rows.reduce((sum, row) => sum + row.eligibleCalls, 0), evaluatedCalls: rows.reduce((sum, row) => sum + row.measuredCalls, 0) },
    pagination: { page, pageSize, totalItems: matches.length, totalPages },
  };
}
function reviewAccount(url, handle) {
  const payload = accountForRequest(url);
  const linkedWallets = reviewWallets.filter(({ profile }) => profile.identity.handle === handle);
  payload.walletIdentity = { state: linkedWallets.length ? "linked" : "unlinked", count: linkedWallets.length, items: linkedWallets.map(({ address, profile }) => ({ ...account.walletIdentity.items[0], address, href: `/wallets/solana-mainnet/${address}`, label: profile.identity.label })) };
  if (handle === "alice") return payload;
  payload.entity.handle = handle;
  payload.profile.displayName = `@${handle}`;
  payload.profile.bio = "Following exact-contract calls, source evidence and market outcomes.";
  payload.profile.sourceUrl = `https://social.example/${handle}`;
  for (const call of payload.measuredCalls) {
    const postId = call.source.sourceUrl.split("/").at(-1);
    call.source = { ...call.source, actorKey: `x:${handle}`, handle, displayName: `@${handle}`, sourceUrl: `https://social.example/${handle}/status/${postId}` };
    if (call.call) {
      call.call.sourceCallKey = `x:${handle}:${call.asset.chainRef}:${call.asset.mint}`;
      call.call.firstSourceUrl = call.source.sourceUrl;
    }
  }
  for (const post of payload.recentPosts) post.sourceUrl = `https://social.example/${handle}/status/${post.id}`;
  if (handle === "newcaller") {
    const pendingMint = reviewCalls.at(-1).asset.mint;
    payload.profile.postsObserved = 1;
    payload.participantProfile = {};
    payload.state.coverage = "observed";
    payload.reputation = { state: "unrated", sourceScore: null, reliability: null, callQuality: null, warningQuality: null, behaviouralRisk: null, observedCalls: 1, observedMentions: 1, measuredCalls: 0, eligibleCalls: 0, meaningfulHitRate: null, dataAsOf: currentPostAt };
    payload.measuredCalls = payload.measuredCalls.filter((call) => call.asset.mint === pendingMint);
    payload.callPagination = { page: 1, pageSize: 20, totalItems: 0, totalPages: 1, historyTotalItems: 1 };
    payload.recentPosts = payload.recentPosts.filter((post) => post.mints.includes(pendingMint));
    payload.activityPagination = { ...payload.activityPagination, totalItems: 1, totalPages: 1 };
    payload.activityStreams.social.count = 1;
  }
  return payload;
}
function reviewTopicMap(url) {
  const requested = Number(url.searchParams.get("period"));
  const windowMinutes = [30, 120, 360].includes(requested) ? requested : 120;
  const labels = ["Launchpad competition", "Creator incentives", "AI agents", "Solana", "Market rotation", "Social apps"];
  const topics = labels.map((label, index) => ({
    key: `fixture:topic:${index}`, label, mentions: [32, 24, 18, 12, 8, 6][index],
    sharePercent: [32, 24, 18, 12, 8, 6][index],
  }));
  return { ...collection(), contract: "public_social_radar_topic_map_v1", windowMinutes, complete: true, totalMentions: 100, otherMentions: 0, topics };
}
function reviewSearch(url) {
  const query = (url.searchParams.get("q") || "").toLowerCase().replace(/^[@$]/, "");
  const candidates = [
    { kind: "mint", key: mint, label: "$DALPHA", description: "Solana · local design fixture", mentionCount: 8, href: `/tokens/${mint}` },
    { kind: "mint", key: paidMint, label: "$PAID", description: "Solana · saved review sample", mentionCount: 12, href: `/tokens/${paidMint}` },
    { kind: "mint", key: ansemMint, label: "$CEDAR", description: "Solana · saved review sample", mentionCount: 4, href: `/tokens/${ansemMint}` },
    { kind: "ticker", key: "DALPHA", label: "$DALPHA", description: "Ticker · two exact tokens", mentionCount: 11, href: "/ticker/DALPHA" },
    ...[...reviewHandles].map((handle) => ({ kind: "account", key: handle, label: `@${handle}`, description: "Account · local design fixture", mentionCount: 6, href: `/accounts/${handle}` })),
  ];
  const items = query.length >= 2 ? candidates.filter((item) => `${item.key} ${item.label}`.toLowerCase().includes(query)).slice(0, 12) : [];
  return { ...collection(items), contract: "public_search_v1", count: items.length };
}
const ownerNotifications = (url) => {
  const payload = {
    ...collection([{
      publicationKey: "fixture:attention-orbit", category: "attention", priority: "normal",
      title: "Orbit has a new independent source",
      summary: "A second source independently verified the demo integration.",
      publishedAt: currentPostAt, eventAt: currentPostAt, href: "/social-radar",
    }]),
    contract: "public_notifications_v1",
    metrics: { published: 1, last24h: 1, byCategory: { attention: 1 } },
  };
  const category = url.searchParams.get("category") || "all";
  if (category !== "all") payload.items = payload.items.filter((item) => item.category === category);
  const limit = Number(url.searchParams.get("limit") || 50);
  payload.items = payload.items.slice(0, limit);
  return payload;
};


let readyDelayMs = 0;
let notificationDelayMs = 0;
// Participant sign-in mode, as the read API's Runtime Control Plane would
// report it. "off" matches the production default.
let participantMode = "off";
const participantError = (code) => ({ detail: { code, message: code } });

const boundedDelay = (value) => Math.max(0, Math.min(10_000, Number.parseInt(value || "0", 10) || 0));
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const board = createTokenBoard(reviewAssets);

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || "/", `http://127.0.0.1:${port}`);
  if (url.pathname === "/api/public/v1/token-board/stream") return board.stream(response);
  let payload = collection([]);
  let status = 200;
  if (url.pathname === "/api/public/v1/token-board/snapshot") payload = board.snapshot();
  else if (url.pathname === "/__fixture/research") {
    researchMode = ["empty", "unavailable"].includes(url.searchParams.get("mode")) ? url.searchParams.get("mode") : "populated";
    payload = { mode: researchMode };
  }
  else if (url.pathname === "/__fixture/participant") {
    participantMode = ["allowlist", "open"].includes(url.searchParams.get("mode")) ? url.searchParams.get("mode") : "off";
    payload = { mode: participantMode };
  }
  else if (url.pathname === "/api/public/v1/participant/admission") {
    const xUserId = url.searchParams.get("x_user_id");
    payload = { mode: participantMode, admitted: xUserId ? participantMode === "open" : null };
  }
  else if (url.pathname === "/api/public/v1/participant/me" || url.pathname === "/api/public/v1/participant/payout-address") {
    // The fixture holds no participant sessions.
    status = 401;
    payload = participantError("participant_session_invalid");
  }
  else if (url.pathname === "/__fixture/latency") {
    readyDelayMs = boundedDelay(url.searchParams.get("ready"));
    notificationDelayMs = boundedDelay(url.searchParams.get("notifications"));
    payload = { ok: true, readyDelayMs, notificationDelayMs };
  }
  else if (url.pathname === "/ready") {
    if (readyDelayMs) await delay(readyDelayMs);
    payload = { ok: true, service: "public-gateway", contract: "public_gateway_v1" };
  }
  else if (url.pathname === "/api/public/v1/notifications") {
    if (notificationDelayMs) await delay(notificationDelayMs);
    status = researchMode === "unavailable" ? 503 : 200;
    payload = ownerNotifications(url);
  }
  else if (process.env.LOCAL_REVIEW_PUBLIC_PORT && Object.hasOwn(reviewDetails, url.pathname)) payload = reviewDetails[url.pathname];
  else if (url.pathname === "/api/public/v1/reports") payload = researchJournal;
  else if (process.env.LOCAL_REVIEW_PUBLIC_PORT && (url.pathname === "/api/public/v1/research/stories" || (url.pathname === "/api/public/v1/research/journal" && url.searchParams.get("timeline") === "thoughts"))) {
    payload = reviewResearchCollection(url);
    if (researchMode === "unavailable") status = 503;
  }
  else if (process.env.LOCAL_REVIEW_PUBLIC_PORT && url.pathname.startsWith("/api/public/v1/research/journal/review-thought-")) {
    const read = reviewThoughts.find((item) => item.entryId === url.pathname.split("/").at(-1))?.read;
    payload = { ...reviewResearchCollection(new URL("/api/public/v1/research/journal?timeline=thoughts", url)), items: read ? [read] : [] };
    delete payload.timeline;
    if (!read) status = 404;
  }
  else if (url.pathname.startsWith("/api/public/v1/research/")) {
    payload = canonicalResearchCollection(url);
    if (url.pathname.split("/").length > 6 && !payload.items.length) status = 404;
  }
  else if (url.pathname === "/api/public/v1/alpha-stories") payload = researchStories;
  else if (url.pathname === "/api/public/v1/overview") payload = overview;
  else if (url.pathname === "/api/public/v1/feed") payload = connectedReviewFeed(url);
  else if (url.pathname === "/api/public/v1/source-alpha") payload = process.env.LOCAL_REVIEW_PUBLIC_PORT ? reviewLeaderboard(url) : leaderboard;
  else if (url.pathname === "/api/public/v1/radar/tokens") payload = collection(process.env.LOCAL_REVIEW_PUBLIC_PORT ? reviewMotions : [motion]);
  else if (url.pathname === "/api/public/v1/radar/topic-map") payload = reviewTopicMap(url);
  else if (url.pathname === "/api/public/v1/search") payload = reviewSearch(url);
  else if (url.pathname === "/api/public/v1/radar/narratives") {
    status = researchMode === "unavailable" ? 503 : 200;
    payload = attentionRadar(url);
  }
  else if (url.pathname === "/api/public/v1/radar/meta") payload = launchMeta;
  else if (url.pathname === "/api/public/v1/intelligence-graph") payload = intelligenceGraph;
  else if (url.pathname === `/api/public/v1/tokens/${mint}`) payload = token;
  else if (url.pathname === `/api/public/v1/tokens/${ansemMint}`) payload = ansemToken;
  else if (url.pathname === `/api/public/v1/tokens/${paidMint}`) payload = paidToken;
  else if (process.env.LOCAL_REVIEW_PUBLIC_PORT && reviewAssets.some((asset) => url.pathname === `/api/public/v1/tokens/${asset.mint}`)) payload = token;
  else if ([alternateMint, "53BKLQCkE5CojVqokUuXyJ6BqVvtApZ7A7iyZBeDo4uY"].some((value) => url.pathname === `/api/public/v1/tokens/${value}`)) {
    const exactMint = decodeURIComponent(url.pathname.split("/").at(-1));
    payload = structuredClone(token);
    payload.entity.mint = exactMint;
    payload.identity.name = exactMint === alternateMint ? "DALPHA Legacy · local fixture" : "Second measured call · local fixture";
    payload.identity.symbol = exactMint === alternateMint ? "DALPHA" : "SECOND";
  }
  else if (url.pathname === `/api/public/v1/tokens/${unavailableMint}`) {
    status = 503;
    payload = { detail: "token projection unavailable" };
  }
  else if (url.pathname === "/api/public/v1/accounts/alice") payload = process.env.LOCAL_REVIEW_PUBLIC_PORT ? reviewAccount(url, "alice") : accountForRequest(url);
  else if (url.pathname.startsWith("/api/public/v1/accounts/") && reviewHandles.has(url.pathname.split("/").at(-1))) payload = reviewAccount(url, url.pathname.split("/").at(-1));
  else if (url.pathname === "/api/public/v1/accounts/unavailable") {
    status = 503;
    payload = { detail: "account projection unavailable" };
  }
  else if (url.pathname === "/api/public/v1/tickers/DALPHA") payload = ticker;
  else if (url.pathname === "/api/public/v1/tickers/UNAVAILABLE") {
    status = 503;
    payload = { detail: "ticker projection unavailable" };
  }
  else if (url.pathname === "/api/public/v1/wallets") payload = process.env.LOCAL_REVIEW_PUBLIC_PORT ? reviewWalletDirectory(url) : walletDirectory;
  else if (process.env.LOCAL_REVIEW_PUBLIC_PORT && url.pathname.startsWith("/api/public/v1/wallets/solana:mainnet/") && reviewWallets.some((item) => item.address === url.pathname.split("/").at(-1))) payload = reviewWallets.find((item) => item.address === url.pathname.split("/").at(-1)).profile;
  else if (url.pathname === `/api/public/v1/wallets/solana:mainnet/${walletAddress}`) payload = wallet;
  else if (url.pathname === `/api/public/v1/wallets/solana:mainnet/${unavailableWalletAddress}`) {
    status = 503;
    payload = { detail: "wallet projection unavailable" };
  }
  else if (url.pathname.startsWith("/api/public/v1/tokens/")) {
    status = 404;
    payload = { detail: "public token not found" };
  }
  if (process.env.LOCAL_REVIEW_PUBLIC_PORT) {
    payload = structuredClone(payload);
    if (payload.contract === "public_token_dossier_v1") payload = reviewToken(payload, decodeURIComponent(url.pathname.split("/").at(-1)));
    if (payload.contract === "public_search_v1") payload.items = payload.items.slice(0, Math.max(1, Math.min(20, Number(url.searchParams.get("limit")) || 12)));
    if (url.pathname === "/api/public/v1/feed") {
      // The older card specimens reuse mints with different display labels.
      // A connected product review must agree with the dossier it opens.
      const symbols = { [mint]: "DALPHA", [paidMint]: "PAID", [ansemMint]: "CEDAR" };
      for (const item of payload.items) {
        if (item.object && symbols[item.object.key]) item.object.ticker = symbols[item.object.key];
        if (item.anatomyKind === "state_ladder") {
          item.handle = "demo_rey";
          item.stateTransition = { ...item.stateTransition, previous: "WATCH", current: "HEATING" };
        }
        if (item.coinThread) item.coinThread.sourceText = item.coinThread.sourceText.replaceAll("$ELON", "$PAID");
        for (const call of item.firstCallsDigest?.calls || []) call.ticker = symbols[call.mint] || call.ticker;
      }
    }
  }
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(payload));
});

server.listen(port, "127.0.0.1");

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
