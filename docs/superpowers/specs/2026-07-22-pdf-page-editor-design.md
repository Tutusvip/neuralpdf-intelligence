# Editor de páginas de PDF (apagar, reordenar, girar, extrair, exportar Word)

## Objetivo

Permitir editar um documento já existente na base de conhecimento: apagar páginas,
reordenar, girar páginas, extrair um intervalo, e exportar o resultado como `.docx`.
O documento original nunca é alterado — toda edição gera uma nova versão vinculada
ao original.

## Decisões de escopo

- **Resultado da edição**: gera um documento novo, separado, vinculado ao original
  via `derived_from` (não substitui/reindexa o original).
- **Operações suportadas (v1)**: apagar páginas, reordenar, girar, extrair um
  intervalo como novo arquivo, exportar para Word.
- **Vínculo**: a nova versão guarda `derived_from` = `file_id` do original; a UI
  mostra um badge "editado de {nome original}".
- **Miniaturas**: geradas sob demanda quando o editor é aberto (não no upload,
  não persistidas em GridFS).
- **Reindexação**: síncrona — o usuário aguarda (mesmo padrão do upload atual via
  `process_pdf`), sem fila/job em background.
- **Exportação Word**: gera o `.docx` e devolve só para download; não entra na
  base de conhecimento, não é indexado.

## Backend

### Modelo (`app/models/domain/file.py`)

Adicionar a `FileRecord`:
- `derived_from: Optional[str] = None` — `file_id` do documento original, quando
  aplicável.
- `edit_ops: Optional[list] = None` — lista das operações aplicadas, para
  auditoria/exibição (ex.: `["delete_page:3", "rotate_page:1:90"]`).

### Novo serviço `app/services/pdf_edit_service.py`

- `get_page_thumbnails(file_id) -> list[dict]`
  Lê o PDF do GridFS via `file_registry_service`, renderiza todas as páginas com
  `pdf2image.convert_from_bytes` em baixa resolução, retorna
  `[{page_number, thumbnail_base64}]`. Não persiste nada.

- `apply_edits(file_id, operations) -> bytes`
  Lê o PDF original do GridFS, usa `PyPDF2.PdfReader`/`PdfWriter` para aplicar,
  em ordem: remoção de páginas marcadas, reordenação, rotação, ou extração de um
  intervalo. Retorna os bytes do novo PDF.

- `export_to_docx(file_id, operations) -> bytes`
  Aplica as mesmas operações (se houver) para montar um PDF intermediário em
  memória, converte com `pdf2docx.Converter`, retorna os bytes do `.docx`.

### Refatoração em `pdf_service.py`

Extrair de `process_pdf` a parte "bytes → hash → texto → cover → GridFS →
registry → `_index_all`" para um helper interno reutilizável que aceita bytes
brutos (hoje só aceita `UploadFile`). `process_pdf` passa a chamar esse helper;
o fluxo de salvar edição também o usa, passando `derived_from`.

### Novos endpoints (`app/api/endpoints/upload.py`)

- `GET /api/documents/{file_id}/pages`
  Retorna as miniaturas via `pdf_edit_service.get_page_thumbnails`.

- `POST /api/documents/{file_id}/edit`
  Body: `{operations: [...], filename: str}`.
  Aplica `apply_edits`, roda pelo helper de ingestão com `derived_from=file_id`,
  síncrono. Retorna o novo documento pronto (200) ou erro.

- `POST /api/documents/{file_id}/export-docx`
  Body: `{operations: [...]}`.
  Retorna o `.docx` como `StreamingResponse` para download direto. Não toca na
  base de conhecimento.

## Frontend

### `ExtractedDataSection.jsx`

- Novo botão "Editar" (ícone lápis) na coluna Ações, ao lado do de excluir —
  visível apenas quando `row.source_type === 'upload'`.
- Quando `row.derived_from` existir, mostrar badge "editado de {nome do
  original}" abaixo do nome do arquivo.

### Novo componente `PdfPageEditorModal.jsx`

- Ao montar: `GET /api/documents/{file_id}/pages` com spinner, renderiza grade
  de miniaturas.
- Cada miniatura: checkbox de seleção para apagar (overlay vermelho quando
  selecionada), ícone de girar 90°, drag handle para reordenar.
- Rodapé: contador "X de Y páginas mantidas", campo de nome da nova versão
  (default `<original>_editado.pdf`), botão **Salvar como nova versão**
  (`POST /edit`, loading síncrono, fecha modal e atualiza a tabela) e botão
  **Exportar Word** (`POST /export-docx`, dispara download do blob).
- Reaproveita `ConfirmDialog` existente para confirmar antes de salvar quando
  há páginas removidas.

## Reuso de infraestrutura existente

- Pipeline de indexação (`_index_all`, Elasticsearch/Neo4j/Qdrant) — sem
  mudanças, só reutilizado pela nova versão.
- Storage (GridFS + coleção `pdf_metadata`) — sem mudanças de esquema além dos
  dois campos novos opcionais.
- `pdf2docx` e `python-docx` já estão em `backend/requirements.txt`.
- `pdf2image` (miniaturas) e `PyPDF2` (manipulação de páginas) já estão em uso
  no projeto.
