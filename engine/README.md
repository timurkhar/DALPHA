# Brain

- [Сборщик пакета оценки](agent_analysis/cognitive_assessment_pack.py) — проверяет временную границу, фиксирует манифесты и вычисляет идентификатор пакета.
- [Расчёт внимания](agent_analysis/cognitive_attention_projection.py) — обрабатывает наблюдения, повторы и независимых авторов.
- [Контракты данных](agent_analysis/cognitive_observation_contract.py) — время события, время получения знаний, идентичность и ссылки на доказательства.
- [Графовый проектор](reference/src/agent_analysis/brain/worker/graph_v3_projector.py) и [векторный поиск](reference/src/agent_analysis/semantic_memory_search.py) — исходники контуров FalkorDB и pgvector для чтения. Их запуск требует полного окружения сервиса.

## Запуск

Python 3.11+. Из корня репозитория в PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r engine/requirements.txt
$env:PYTHONPATH = (Resolve-Path engine).Path
.\.venv\Scripts\python engine/examples/attention_snapshot.py
.\.venv\Scripts\python engine/examples/assessment_pack.py
```

Первый пример вычисляет 23 метрики внимания на шести наблюдениях. Второй собирает два `AssessmentPackV1` и показывает, как поздний факт меняет манифест и идентификатор. Оба примера работают без БД, графового сервера и вызова модели.

[Карта компонентов](../docs/engine-architecture.md) · [Лицензия](LICENSE) · [Уведомления об исходниках](NOTICE)
