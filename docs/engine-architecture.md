# Как работает Brain

В центре контура находится PostgreSQL. Хронологическая память, граф и векторный поиск помогают выбрать контекст. Сборщик сохраняет границу времени, ссылки на точные версии и явные пробелы перед оценкой модели.

![Данные, память и оценка Brain](diagrams/brain-memory-stack.svg)

## От события к контексту

| Граница | Кто за что отвечает | Исходный код |
| --- | --- | --- |
| HTTP-вход | FastAPI принимает доставку. Сырая доставка и её идентичность дают основу для повторной обработки и проверки происхождения. | [Роутер приёма X](../engine/reference/src/agent_analysis/api/routers/twitterapi_ingress.py) |
| Хронологическая обработка | Воркер обрабатывает события по временным окнам. При выдаче контекста важно отделять время события от момента, когда источник стал известен. | [Воркер](../engine/reference/src/agent_analysis/polling/chronological_worker.py), [контракт наблюдения](../engine/agent_analysis/cognitive_observation_contract.py) |
| Внимание | Проектор различает объём наблюдений и независимость источников. Результат ссылается на манифест исходных данных. | [Проекция](../engine/agent_analysis/cognitive_attention_projection.py), [пример](../engine/examples/attention_snapshot.py) |
| Графовая память | Из допущенных фактов проецируются позиции и отношения в FalkorDB. PostgreSQL хранит журнал проекции и ссылки на исходные эпизоды. Чтение ограничено причинным срезом. | [Проектор](../engine/reference/src/agent_analysis/brain/worker/graph_v3_projector.py), [логика позиций](../engine/reference/src/agent_analysis/brain/pure/graph_v3_stance.py), [чтение](../engine/reference/src/agent_analysis/cognitive_graph_memory_recall.py), [SQL журнала](../engine/reference/sql/postgres/357_graph_v3_projection.sql) |
| Векторная память | Воркер готовит эмбеддинги, PostgreSQL с pgvector хранит векторы. Поиск возвращает смысловых соседей и ссылки на них. Их релевантность помогает отбору контекста, а утверждения по-прежнему проверяются через источники. | [Воркер эмбеддингов](../engine/reference/src/agent_analysis/semantic_embedding_worker.py), [поиск](../engine/reference/src/agent_analysis/semantic_memory_search.py), [DDL и размерности](../engine/reference/sql/bootstrap/optional-vector.sql) |
| Пакет оценки | Сборщик принимает источники, память, факты рынка и другие слои через типизированные манифесты. Ограничения входа, временной срез и отпечаток фиксируются перед вызовом модели. | [Сборщик](../engine/agent_analysis/cognitive_assessment_pack.py), [контракты оценки и карточки](../engine/agent_analysis/cognitive_assessment_contract.py), [пример с двумя срезами](../engine/examples/assessment_pack.py) |
| Интерфейс | Journal Brain показывает исследовательские записи. Token Board использует отдельный путь рыночных снимков и обновлений строк. | [Journal Brain](../app/app/journal-brain/page.tsx), [клиент Token Board](../app/app/token-board/token-board-live.tsx) |

## Что можно проверить локально

[Запуск примеров движка](../engine/README.md) проверяет расчёт внимания и сбор пакета. В примере замер объёма происходит в 09:25 и становится известен системе в 09:38. В пакете на 09:30 замера ещё нет, в пакете на 09:40 он уже есть. Оба пакета содержат собственный идентификатор и манифесты 11 слоёв.

Для исполнения модулей из раздела `engine/reference/` нужны зависимости полного сервиса. Веб-версия в этом репозитории получает сохранённые результаты от локального шлюза. Эмбеддинги и ответы модели в этом режиме не вычисляются.
