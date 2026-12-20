# DALPHA | Where Alpha?

**A research system for crypto markets.** DALPHA connects attention on X, market narratives, source histories and on-chain observations. It helps researchers see what changed around an asset or project, who reported it first, what evidence supports the claim and what happened next.

[Open the local app](http://127.0.0.1:3129/) · [Brain source code](engine/agent_analysis/) · [Run the examples](engine/README.md#running-the-examples)

![DALPHA feed showing posts, signals and measured outcomes](docs/screenshots/feed.png)

## What DALPHA does

Posts on X can provide early context. A single post can generate dozens of quotes, and multiple contracts can share a ticker. By the time you review a signal, you may already know things that were unavailable when it appeared. DALPHA links each post to a specific entity, preserves its provenance and reconstructs what a researcher could have known at the time of an assessment.

- **Feed and profiles** trace a signal back to its original post, author, context and asset, then show subsequent observations.
- **Radars and the graph** show where attention is growing and how accounts, assets and narratives connect.
- **Journal Brain** pairs research findings with their supporting evidence.
- **Leaderboard** tracks measured outcomes by source. Scores stay blank when the sample is too small.
- **Token Board** shows market activity, flows and holder data. After the initial snapshot, the table receives partial updates over Server-Sent Events (SSE).

[Source rankings](docs/screenshots/leaderboard.png) · [Token Board](docs/screenshots/token-board.png) · [Journal Brain](docs/screenshots/journal-brain.png) · [Mobile feed](docs/screenshots/feed-mobile.png)

## From a post to a finding

An author announces a project integration. Another account quotes the post. Later, an independent source verifies the integration and trading volume rises.

1. A webhook records the original post. Normalization preserves the author, timestamp and origin of the quote.
2. The system extracts the integration claim and links it to a specific project or asset. For tokens, it uses the network and contract address.
3. The post and quote become two observations with a shared origin. Independent verification adds a second source. Chronological and graph memory supply earlier context.
4. DALPHA records the cutoff and source versions in an evidence pack. The model assesses that pack. The researcher can inspect the finding, its basis and any gaps.
5. The volume increase enters an assessment only once the system learns of it. Researchers can compare later observations with the original assessment. Timing alone cannot establish causation.

### How DALPHA handles time

![Event time and knowledge time for a single observation](docs/diagrams/evidence-cutoff.svg)

## Architecture

![DALPHA assessment pipeline from raw data through memory and the evidence pack to the research finding](docs/diagrams/research-architecture.svg)

| Engineering challenge | Approach |
| --- | --- |
| Duplicate deliveries and provenance | The HTTP endpoint stores each raw delivery and its identity. Normalization runs separately and retains a link to the original event. |
| Ambiguous entities | Network and address identify the asset. Claim origin, quotation history and market data availability remain explicit. |
| Context and memory | PostgreSQL holds facts, episodes, packs and assessment versions. The graph projection links back to source episodes. Context assembly accounts for both event time and knowledge time. |
| Model assessment | Code selects evidence and enforces size limits before the LLM call. Each validated assessment references the exact input pack version. |
| Live market updates | A shared gateway receives a bounded, versioned snapshot. The client loads it once, applies row changes and requests a fresh snapshot after a sequence gap. |

### How Token Board receives updates

![Gateway, HTTP snapshot and SSE patches with recovery after a sequence gap](docs/diagrams/token-board-stream.svg)

**Stack** — Python, FastAPI, PostgreSQL, FalkorDB, TypeScript, Next.js and SSE.

### Memory and storage

![PostgreSQL, FalkorDB, pgvector and Brain assessment assembly](docs/diagrams/brain-memory-stack.svg)

[Module map and SQL for the full architecture](docs/engine-architecture.md).

## Code walkthrough

| Start here | What to inspect |
| --- | --- |
| [Attention projection](engine/agent_analysis/cognitive_attention_projection.py) | The metric calculation and how it accounts for independent sources. |
| [Assessment pack builder](engine/agent_analysis/cognitive_assessment_pack.py) | Cutoff checks, required manifests and pack identity. |
| [Graph projector](engine/reference/src/agent_analysis/brain/worker/graph_v3_projector.py) and [vector search](engine/reference/src/agent_analysis/semantic_memory_search.py) | Selected excerpts from the FalkorDB and pgvector pipelines. |
| [Evidence cutoff](examples/evidence_window.py) | A standalone example with synthetic observations, a repeated report from one source and a market snapshot received after the cutoff. |
| [Mock gateway](app/local/gateway.mjs) | Contracts for the feed, research cards and rankings. |
| [Token Board client](app/app/token-board/token-board-live.tsx) and [SSE simulator](app/local/token-board-fixture.mjs) | Initial HTTP snapshot, field updates and event sequencing. |

[Run both Brain examples](engine/README.md) to compute attention metrics and build assessment packs from synthetic inputs. Only the second pack contains the market measurement.

## Run locally

### Docker Compose

```sh
docker compose up --build
```

Open [localhost:3129](http://127.0.0.1:3129/). The container runs the UI and a local gateway with demo data. To change the port, copy `.env.example` to `.env` and set `DALPHA_PORT`.

### Node.js without Docker

Use Node.js 22. Run these commands from the repository root.

```powershell
cd app
npm ci
npm run dev
```

Open [localhost:3129](http://127.0.0.1:3129/). Next.js and the mock gateway start together. The screens use prepared data. Token Board generates changes locally and streams them over SSE.

The UI uses fictional examples, including precomputed Brain assessments. The examples in `engine/` run separately and compute attention metrics and an assessment pack.

## Repository layout

```text
app/app/                Next.js routes and HTTP adapters
app/local/              Local gateway, fixtures and SSE generator
engine/agent_analysis/  Runnable subset of the Python Brain engine
engine/reference/       Worker, search and SQL source files for review
engine/examples/        Attention and pack assembly examples
examples/               Simplified evidence cutoff example
docs/diagrams/          Architecture diagrams
docs/screenshots/       Interface screenshots
```

## Explore DALPHA

All screenshots below come from the local demo and use synthetic data.

### Overview — system status

The home screen brings together active research, market attention and recent events. Open the feed, a source or an individual observation from here.

![DALPHA overview and navigation](docs/screenshots/overview.png)

### Feed — signal history

The feed shows the original post, asset, related context and available measurements. Open an asset from its card or compare posts from several sources.

[Desktop feed](docs/screenshots/feed.png) · [Mobile feed](docs/screenshots/feed-mobile.png)

### Journal Brain — research findings

The journal collects research entries. Open an entry to trace its findings back to observations and sources.

![Research entries in Journal Brain](docs/screenshots/journal-brain.png)

### Leaderboard — source history

Compare sources by measured outcomes and the share of early observations. Search in list or card view and open individual profiles. Small samples may have no score.

![Leaderboard showing source rankings and signal outcomes](docs/screenshots/leaderboard.png)

### Token Board — market and holders

The table shows rankings, holder concentration and short-term flows. The demo updates numeric fields through the same client-side SSE path that receives row patches.

![Token Board showing market metrics, rankings and holder data](docs/screenshots/token-board.png)

### More screens

| Screen | What to explore | Screenshot |
| --- | --- | --- |
| Hot Motion | Assets attracting more mentions and independent authors. | [View](docs/screenshots/hot-motion.png) |
| Social Radar | Topics gaining attention and the posts behind them. | [View](docs/screenshots/social-radar.png) |
| Intelligence Graph | Relationships among accounts, assets, narratives and other entities. | [View](docs/screenshots/intelligence-graph.png) |
| Alpha Threads | Stories that connect multiple episodes and evolve over time. | [View](docs/screenshots/alpha-threads.png) |
| Wallets | A directory of wallets with links to observed activity by address. | [View](docs/screenshots/wallets.png) |
| Notifications | Changes captured in the demo dataset. | [View](docs/screenshots/notifications.png) |
| Rewards | Simulated submission reviews and reward history. | [View](docs/screenshots/rewards.png) |
| Launchpad | A preview of the product. | [View](docs/screenshots/launchpad.png) |
| Documentation | A guide to observations, outcomes and attribution rules. | [View](docs/screenshots/docs.png) |
