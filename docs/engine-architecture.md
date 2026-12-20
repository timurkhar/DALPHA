# How Brain works

PostgreSQL is the system of record. Chronological memory, the graph and vector search help select context. Before the model runs, the builder records a cutoff, references to exact versions and known gaps.

![Brain data, memory and assessment](diagrams/brain-memory-stack.svg)

## From events to context

| Boundary | Responsibilities | Source code |
| --- | --- | --- |
| HTTP ingestion | FastAPI receives the payload. Storing the raw delivery and its identity enables replay and provenance checks. | [X ingestion router](../engine/reference/src/agent_analysis/api/routers/twitterapi_ingress.py) |
| Chronological processing | A worker processes events in time windows. Context retrieval distinguishes event time from the time the source became known. | [Worker](../engine/reference/src/agent_analysis/polling/chronological_worker.py), [observation contract](../engine/agent_analysis/cognitive_observation_contract.py) |
| Attention | The projector measures observation volume and source independence separately. The output references the input manifest. | [Projection](../engine/agent_analysis/cognitive_attention_projection.py), [example](../engine/examples/attention_snapshot.py) |
| Graph memory | The projector writes positions and relationships from accepted facts to FalkorDB. PostgreSQL stores the projection log and links to source episodes. Reads respect the causal cutoff. | [Projector](../engine/reference/src/agent_analysis/brain/worker/graph_v3_projector.py), [position logic](../engine/reference/src/agent_analysis/brain/pure/graph_v3_stance.py), [reads](../engine/reference/src/agent_analysis/cognitive_graph_memory_recall.py), [log SQL](../engine/reference/sql/postgres/357_graph_v3_projection.sql) |
| Vector memory | A worker generates embeddings. PostgreSQL stores vectors via pgvector. Search returns semantic neighbors with references. Relevance guides context selection, while original sources support claim verification. | [Embedding worker](../engine/reference/src/agent_analysis/semantic_embedding_worker.py), [search](../engine/reference/src/agent_analysis/semantic_memory_search.py), [DDL and dimensions](../engine/reference/sql/bootstrap/optional-vector.sql) |
| Assessment pack | Typed manifests carry sources, memory, market facts and other layers into the builder. It sets input limits, cutoff and fingerprint before calling the model. | [Builder](../engine/agent_analysis/cognitive_assessment_pack.py), [assessment and card contracts](../engine/agent_analysis/cognitive_assessment_contract.py), [two-cutoff example](../engine/examples/assessment_pack.py) |
| Interface | Journal Brain displays research entries. Token Board uses a separate path for market snapshots and row updates. | [Journal Brain](../app/app/journal-brain/page.tsx), [Token Board client](../app/app/token-board/token-board-live.tsx) |

## What you can verify locally

[Run the engine examples](../engine/README.md) to check attention metrics and pack assembly. The volume observation occurs at 09:25 and reaches the system at 09:38. The 09:30 pack excludes it. The 09:40 pack includes it. Each pack has its own ID and manifests for 11 layers.

Modules in `engine/reference/` require the full service dependencies. The web demo reads saved results from a local gateway and runs without computing embeddings or calling a model.
