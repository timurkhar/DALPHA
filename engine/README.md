# Brain

- [Assessment pack builder](agent_analysis/cognitive_assessment_pack.py) checks the time cutoff, records manifests and computes the pack ID.
- [Attention metrics](agent_analysis/cognitive_attention_projection.py) account for observations, repeated reports and independent authors.
- [Data contracts](agent_analysis/cognitive_observation_contract.py) define event time, knowledge time, identity and evidence references.
- [Graph projector](reference/src/agent_analysis/brain/worker/graph_v3_projector.py) and [vector search](reference/src/agent_analysis/semantic_memory_search.py) show how FalkorDB and pgvector fit into the system. Running these modules requires the full service environment.

## Running the examples

Use Python 3.11 or later. Run these commands in PowerShell from the repository root.

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r engine/requirements.txt
$env:PYTHONPATH = (Resolve-Path engine).Path
.\.venv\Scripts\python engine/examples/attention_snapshot.py
.\.venv\Scripts\python engine/examples/assessment_pack.py
```

The first example computes 23 attention metrics from six observations. The second builds two `AssessmentPackV1` instances and shows how a late observation changes the manifest and pack ID. Both run without a database, graph server or model call.

[Component map](../docs/engine-architecture.md) · [License](LICENSE) · [Source notices](NOTICE)
