# Scripts operacionais

Rode a partir da raiz do projeto (onde está o `docker-compose.yml`).

- **`fix_neo4j.ps1`** — corrige o erro `Neo4j is already running (pid:X)` que aparece quando o container é derrubado sem shutdown limpo. Por padrão só recria o container (mantém os dados). Passe `-WipeData` só se isso não resolver e você aceitar perder o grafo.
- **`get_logs.ps1`** — `docker logs backend > backend_full_log.txt`, útil pra mandar o log completo do backend pra alguém sem precisar de acesso ao Docker.
- **`backup.ps1`** — faz backup dos volumes do Mongo, Neo4j, Qdrant e Elasticsearch para `./backups/<data>/*.tar.gz` (pasta fora do git). Roda com os containers no ar, sem downtime. Rode manualmente antes de qualquer mudança arriscada; ainda não é agendado automaticamente. Passe `-OutDir` para salvar em outro lugar (ex.: um HD externo ou pasta sincronizada na nuvem).
