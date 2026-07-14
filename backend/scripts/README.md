# Scripts de manutenção do backend

Rode todos a partir de `backend/` (ex.: `python scripts/reindex_all.py`) com o `docker-compose` no ar — cada um se conecta direto em Mongo/Qdrant/Neo4j/Elasticsearch.

- **`reindex_all.py`** — reconstrói os índices Elasticsearch/Neo4j/Qdrant a partir do que já está em `pdf_metadata`. Use depois de uma migração de schema ou se um dos índices ficou dessincronizado.
- **`migrate_file_id.py`** — backfill do `file_id` canônico (ver `backend/app/services/file_registry_service.py`) em registros antigos. Idempotente, seguro rodar mais de uma vez.
- **`clear_translations.py`** — apaga todas as tarefas de tradução e os arquivos traduzidos no GridFS. Destrutivo — use só se quiser zerar o histórico de traduções.
