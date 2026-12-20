# DALPHA web app

```powershell
npm ci
npm run dev
```

Open http://127.0.0.1:3129. The command starts Next.js on port 3129 and the local HTTP gateway on port 4129. Both listen on loopback only. Data and scenarios live in `local/fixtures`, `local/gateway.mjs`, `local/token-board-fixture.mjs` and components with a preview mode.

Start with Overview, then explore the feed, radars, graph, Journal Brain, profiles and Leaderboard. Token Board loads a populated table from an HTTP snapshot and receives field updates over SSE. Documentation runs locally. Launchpad uses its built-in preview and Rewards simulates payouts. The public UI reads local demo data. This setup excludes X sign-in, actual payouts, RPC access and live model assessments.

## Engineering walkthrough

| Boundary | Design decision |
| --- | --- |
| External source → durable event | The HTTP webhook stores the delivery. Normalization can run again with the same post identity and provenance. The system selectively adds context to thread history. |
| Text → claim and entity | Extraction preserves author, source, modality and polarity. Network and contract identify an asset so tokens with the same ticker remain distinct. |
| Stream → context | Brain tracks when an event happened and when the system learned about it. Attention metrics distinguish copies, repeats and independent observations. History and relationships inform evidence selection. |
| Evidence → assessment | Code selects the evidence. The model receives a bounded, versioned pack with explicit gaps. Schema validation produces a research record that reviewers can inspect. |
| Market stream → UI | A separate service aggregates transactions. The gateway reads bounded, versioned datasets with ETags. The browser loads one snapshot and applies row patches over SSE. A sequence gap triggers a fresh snapshot. |

[Case study and runnable Python example](../README.md).
