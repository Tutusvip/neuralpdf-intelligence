# PDF Page Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user open any uploaded PDF from "Dados Estruturados", delete/reorder/rotate/extract pages in a thumbnail-grid modal, save the result as a new document linked to the original, or export it directly as a `.docx` download.

**Architecture:** A new backend service (`pdf_edit_service`) reads the original PDF from GridFS, applies page operations with PyPDF2, and either (a) hands the resulting bytes to a new `pdf_service.ingest_bytes()` helper — extracted from the existing `process_pdf()` — to run through the normal ingestion pipeline (GridFS + Mongo + Elasticsearch + Neo4j + Qdrant) as a brand-new document tagged with `derived_from`, or (b) converts the bytes to `.docx` with `pdf2docx` and streams them back for download. The frontend adds an "Editar" button to the existing document table that opens a thumbnail-grid modal built on the same visual patterns as `ConfirmDialog`.

**Tech Stack:** FastAPI, PyPDF2 (page manipulation), pdf2image (thumbnails, already used for cover generation), pdf2docx (Word export), pymongo/GridFS, React, lucide-react icons.

## Global Constraints

- The original document is never modified or re-indexed — every edit produces a new, separate document (spec: "Vínculo").
- No new pip packages: `pypdf2`, `pdf2image`, `pdf2docx`, `python-docx` are already in `backend/requirements.txt`.
- No JS test framework exists in this repo (`frontend/package.json` has none) — frontend tasks are verified manually via the dev server, not automated tests.
- Backend tests hit a real MongoDB/GridFS (no mongomock) and follow the `test_owner` / `cleanup_registry` fixture pattern from `backend/tests/conftest.py`.
- Page-editing operations are represented as a single unified `pages` list: `[{"page_number": int, "rotation": int}]`, in the desired final order. Deleting a page = omitting it. Reordering = the list order. Extracting a range = only including those pages. Rotation is one of `0/90/180/270`.
- Every new/changed backend route lives under the existing `/api` prefix and reuses `Depends(get_current_user)` + the same ownership-check pattern as `pdf_service.delete_document` (404 if missing, 403 if owned by someone else).

---

### Task 1: `derived_from` / `edit_ops` fields on the file registry

**Files:**
- Modify: `backend/app/models/domain/file.py`
- Modify: `backend/app/services/file_registry_service.py:30-62` (`register()`)
- Test: `backend/tests/test_file_registry_service.py`

**Interfaces:**
- Produces: `file_registry_service.register(..., derived_from: Optional[str] = None, edit_ops: Optional[list] = None) -> dict` — the returned/stored metadata dict now always has `derived_from` and `edit_ops` keys (both `None` unless supplied).

- [ ] **Step 1: Write the failing test**

Append to `backend/tests/test_file_registry_service.py` (create the file with this content if it doesn't already define these fixtures' usage — check the file first; if it already has tests, add this test function to it using the same `test_owner`/`cleanup_registry` fixtures already used elsewhere in the file):

```python
def test_register_stores_derived_from_and_edit_ops(test_owner, cleanup_registry):
    file_id = cleanup_registry(f"test_{uuid.uuid4().hex}")
    ops = [{"page_number": 1, "rotation": 90}, {"page_number": 2, "rotation": 0}]

    metadata = file_registry_service.register(
        file_id=file_id, filename="editado.pdf", text_content="conteudo",
        owner=test_owner, derived_from="original_file_id_123", edit_ops=ops,
    )

    assert metadata["derived_from"] == "original_file_id_123"
    assert metadata["edit_ops"] == ops

    stored = file_registry_service.get(file_id)
    assert stored["derived_from"] == "original_file_id_123"
    assert stored["edit_ops"] == ops


def test_register_defaults_derived_from_and_edit_ops_to_none(test_owner, cleanup_registry):
    file_id = cleanup_registry(f"test_{uuid.uuid4().hex}")

    metadata = file_registry_service.register(
        file_id=file_id, filename="normal.pdf", text_content="conteudo", owner=test_owner,
    )

    assert metadata["derived_from"] is None
    assert metadata["edit_ops"] is None
```

Make sure the top of the file imports what these tests need:

```python
import uuid
from app.services.file_registry_service import file_registry_service
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && pytest tests/test_file_registry_service.py -v -k "derived_from"`
Expected: FAIL — `KeyError: 'derived_from'` (the field doesn't exist in the stored dict yet).

- [ ] **Step 3: Add the fields to the domain model**

In `backend/app/models/domain/file.py`, add two fields to `FileRecord`:

```python
class FileRecord(BaseModel):
    file_id: str
    filename: str
    hash: Optional[str] = None
    owner: Optional[str] = None
    page_count: Optional[int] = None
    upload_date: Optional[datetime] = None
    cover_id: Optional[str] = None
    status: FileStatus = FileStatus.UPLOADED
    store_status: dict = {}
    derived_from: Optional[str] = None
    edit_ops: Optional[list] = None
```

- [ ] **Step 4: Add the parameters to `register()`**

In `backend/app/services/file_registry_service.py`, change the `register` signature and body:

```python
    def register(
        self,
        *,
        file_id: str,
        filename: str,
        text_content: str,
        owner: Optional[str],
        file_hash: Optional[str] = None,
        cover_id: Optional[str] = None,
        page_count: int = 1,
        source_type: str = "upload",
        derived_from: Optional[str] = None,
        edit_ops: Optional[list] = None,
    ) -> dict:
        metadata = {
            "filename": filename,
            "hash": file_hash,
            "file_id": file_id,
            "gridfs_id": file_id,  # dual-write for one release; drop once backfill is confirmed complete
            "cover_id": str(cover_id) if cover_id else None,
            "text_content": text_content,
            "page_count": page_count,
            "upload_date": datetime.utcnow(),
            "status": FileStatus.UPLOADED.value,
            "source_type": source_type,
            "derived_from": derived_from,
            "edit_ops": edit_ops,
        }
        if owner:
            # Omit the key entirely rather than writing `"owner": None` -
            # owner_filter() (app/core/security.py) treats a MISSING owner
            # field as "legacy/ownerless, visible to everyone", but an
            # explicit null value doesn't match its $exists check and would
            # silently hide the record from every user.
            metadata["owner"] = owner
        self.collection.insert_one(metadata)
        return metadata
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd backend && pytest tests/test_file_registry_service.py -v -k "derived_from"`
Expected: PASS (2 tests)

- [ ] **Step 6: Run the full existing test suite to check for regressions**

Run: `cd backend && pytest tests/ -v`
Expected: All tests PASS (no existing test asserts the exact key set of `register()`'s return value, so adding keys is additive and safe).

- [ ] **Step 7: Commit**

```bash
git add backend/app/models/domain/file.py backend/app/services/file_registry_service.py backend/tests/test_file_registry_service.py
git commit -m "feat: add derived_from/edit_ops fields to file registry"
```

---

### Task 2: Extract `pdf_service.ingest_bytes()` from `process_pdf()`

**Files:**
- Modify: `backend/app/services/pdf_service.py:28-116`
- Test: `backend/tests/test_pdf_service_ingest_bytes.py` (new)

**Interfaces:**
- Consumes: `file_registry_service.register(..., derived_from=None, edit_ops=None)` from Task 1.
- Produces: `pdf_service.ingest_bytes(content: bytes, filename: str, owner: str = None, derived_from: str = None, edit_ops: list = None) -> dict` — returns `{"id": str, "filename": str, "message": str, "text_preview": str, "extracted_data": ...}`, same shape `process_pdf` already returns. `process_pdf` becomes a thin wrapper that reads the `UploadFile` and delegates to it.

- [ ] **Step 1: Write the failing test**

Create `backend/tests/test_pdf_service_ingest_bytes.py`:

```python
"""
process_pdf() was split into a thin UploadFile-reading wrapper and a new
ingest_bytes() that both process_pdf (uploads) and the page-editor's
"save as new version" flow can call directly with raw bytes.
"""
import pytest
from app.services.pdf_service import pdf_service


class _DummyUploadFile:
    def __init__(self, filename, content):
        self.filename = filename
        self._content = content

    async def read(self):
        return self._content


@pytest.mark.asyncio
async def test_process_pdf_delegates_to_ingest_bytes(monkeypatch):
    captured = {}

    async def fake_ingest_bytes(content, filename, owner=None, derived_from=None, edit_ops=None):
        captured["content"] = content
        captured["filename"] = filename
        captured["owner"] = owner
        captured["derived_from"] = derived_from
        captured["edit_ops"] = edit_ops
        return {"id": "fake-id", "filename": filename, "message": "ok", "text_preview": "", "extracted_data": None}

    monkeypatch.setattr(pdf_service, "ingest_bytes", fake_ingest_bytes)

    upload = _DummyUploadFile("teste.pdf", b"%PDF-1.4 conteudo de teste")
    result = await pdf_service.process_pdf(upload, owner="tester_owner")

    assert captured["content"] == b"%PDF-1.4 conteudo de teste"
    assert captured["filename"] == "teste.pdf"
    assert captured["owner"] == "tester_owner"
    assert captured["derived_from"] is None
    assert result["id"] == "fake-id"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && pytest tests/test_pdf_service_ingest_bytes.py -v`
Expected: FAIL — `AttributeError: 'PDFService' object has no attribute 'ingest_bytes'` (monkeypatch.setattr on a non-existent attribute raises).

- [ ] **Step 3: Extract `ingest_bytes` and slim down `process_pdf`**

In `backend/app/services/pdf_service.py`, replace the existing `process_pdf` method (lines 28-116) with:

```python
    async def process_pdf(self, file: UploadFile, owner: str = None):
        logger.info("Starting processing of %s", file.filename)
        content = await file.read()
        logger.info("File read: %d bytes", len(content))
        return await self.ingest_bytes(content, file.filename, owner=owner)

    async def ingest_bytes(
        self, content: bytes, filename: str, owner: str = None,
        derived_from: str = None, edit_ops: list = None,
    ) -> dict:
        """Bytes-in ingestion tail shared by process_pdf (uploads) and the
        page-editor's 'save as new version' flow: hash -> dedupe -> extract
        text -> cover -> GridFS -> registry -> index -> LLM extraction."""
        if len(content) > MAX_UPLOAD_SIZE_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"Arquivo excede o limite de {MAX_UPLOAD_SIZE_BYTES // (1024*1024)}MB"
            )

        # Calculate Hash
        file_hash = hashlib.sha256(content).hexdigest()

        # Check Duplicate
        if self.registry.find_by_hash(file_hash):
            logger.info("Skipping %s: duplicate found", filename)
            raise HTTPException(status_code=400, detail="File already exists")

        # Extract Text
        try:
            if filename.lower().endswith('.md'):
                text = content.decode('utf-8', errors='replace')
                page_count = 1
                logger.info("Markdown text extracted: %d chars", len(text))
            else:
                pdf_reader = PdfReader(io.BytesIO(content))
                text = ""
                for page in pdf_reader.pages:
                    text += page.extract_text() + "\n"
                page_count = len(pdf_reader.pages)
                logger.info("Text extracted: %d chars", len(text))
        except Exception as e:
            logger.error("Error extracting text: %s", e)
            raise HTTPException(status_code=500, detail=f"Failed to extract text: {str(e)}")

        # Extract Cover Image (First page)
        cover_id = None
        if not filename.lower().endswith('.md'):
            try:
                images = convert_from_bytes(content, first_page=1, last_page=1, fmt='jpeg')
                if images:
                    img_byte_arr = io.BytesIO()
                    images[0].save(img_byte_arr, format='JPEG')
                    cover_id = self.fs.put(img_byte_arr.getvalue(), filename=f"{filename}_cover.jpg")
                    logger.info("Cover image generated for %s", filename)
            except Exception as e:
                logger.warning("Failed to extract cover for %s: %s", filename, e)

        # Store in GridFS
        file_id = self.fs.put(content, filename=filename)
        logger.info("Stored in GridFS with ID: %s", file_id)

        # Store Metadata (canonical file_id == stringified GridFS id)
        metadata = self.registry.register(
            file_id=str(file_id),
            filename=filename,
            file_hash=file_hash,
            cover_id=cover_id,
            text_content=text,
            page_count=page_count,
            owner=owner,
            derived_from=derived_from,
            edit_ops=edit_ops,
        )

        index_status = self._index_all(str(file_id), filename, text, metadata)

        # Extract Structured Data
        extracted_data = await llm_service.extract_data(text)
        logger.info("LLM extraction complete for %s", filename)

        if extracted_data:
            if isinstance(extracted_data, str):
                try:
                    extracted_data = json.loads(extracted_data)
                except:
                    pass

            self.structured_collection.insert_one({
                "file_id": str(file_id),
                "filename": filename,
                "upload_date": datetime.utcnow(),
                "data": extracted_data,
                "owner": owner
            })
            logger.info("Structured data stored for %s", filename)

        logger.info("Ingestion of %s finished successfully", filename)
        return {"id": str(file_id), "filename": filename, "message": "Uploaded successfully", "text_preview": text[:100], "extracted_data": extracted_data}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && pytest tests/test_pdf_service_ingest_bytes.py -v`
Expected: PASS

- [ ] **Step 5: Run the full existing test suite to check for regressions**

Run: `cd backend && pytest tests/ -v`
Expected: All tests PASS — `process_pdf`'s observable behavior (return shape, exceptions, side effects) is unchanged, only restructured.

- [ ] **Step 6: Commit**

```bash
git add backend/app/services/pdf_service.py backend/tests/test_pdf_service_ingest_bytes.py
git commit -m "refactor: extract pdf_service.ingest_bytes from process_pdf"
```

---

### Task 3: `pdf_edit_service` — read source PDF + `apply_edits`

**Files:**
- Create: `backend/app/services/pdf_edit_service.py`
- Test: `backend/tests/test_pdf_edit_service.py` (new)

**Interfaces:**
- Consumes: `file_registry_service.get(file_id)`, `file_registry_service.get_fs()` (existing).
- Produces:
  - `pdf_edit_service.apply_edits(file_id: str, pages: list[dict], owner: str = None) -> bytes` — `pages` is `[{"page_number": int, "rotation": int}]`; raises `HTTPException(404)` if the document doesn't exist, `HTTPException(403)` if `owner` doesn't match, `HTTPException(400)` if `pages` is empty or references an invalid page/rotation.
  - `pdf_edit_service._get_source_bytes(file_id: str, owner: str = None) -> bytes` (internal, used by Tasks 4 and 5 too).

- [ ] **Step 1: Write the failing test**

Create `backend/tests/test_pdf_edit_service.py`:

```python
"""
Covers pdf_edit_service: reading a stored PDF back out of GridFS and applying
page operations (delete/reorder/rotate/extract), all expressed as a single
unified `pages` list (see docs/superpowers/specs/2026-07-22-pdf-page-editor-design.md).
"""
import io
import uuid
import pytest
from fastapi import HTTPException
from PyPDF2 import PdfReader, PdfWriter
from app.services.file_registry_service import file_registry_service


def _make_pdf_bytes(num_pages=3):
    writer = PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _seed_document(owner, cleanup_registry, num_pages=3):
    content = _make_pdf_bytes(num_pages)
    fs = file_registry_service.get_fs()
    gridfs_id = fs.put(content, filename="seed.pdf")
    file_id = str(gridfs_id)
    cleanup_registry(file_id)
    file_registry_service.register(
        file_id=file_id, filename="seed.pdf", file_hash=f"hash_{uuid.uuid4().hex}",
        text_content="", page_count=num_pages, owner=owner,
    )
    return file_id


def test_apply_edits_deletes_pages(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=3)

    result_bytes = pdf_edit_service.apply_edits(
        file_id, [{"page_number": 1, "rotation": 0}, {"page_number": 3, "rotation": 0}], owner=test_owner,
    )

    reader = PdfReader(io.BytesIO(result_bytes))
    assert len(reader.pages) == 2


def test_apply_edits_reorders_pages(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=3)

    result_bytes = pdf_edit_service.apply_edits(
        file_id,
        [{"page_number": 3, "rotation": 0}, {"page_number": 1, "rotation": 0}, {"page_number": 2, "rotation": 0}],
        owner=test_owner,
    )

    reader = PdfReader(io.BytesIO(result_bytes))
    assert len(reader.pages) == 3


def test_apply_edits_rotates_page(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=1)

    result_bytes = pdf_edit_service.apply_edits(
        file_id, [{"page_number": 1, "rotation": 90}], owner=test_owner,
    )

    reader = PdfReader(io.BytesIO(result_bytes))
    assert reader.pages[0].rotation % 360 == 90


def test_apply_edits_rejects_empty_page_list(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=2)

    with pytest.raises(HTTPException) as exc_info:
        pdf_edit_service.apply_edits(file_id, [], owner=test_owner)
    assert exc_info.value.status_code == 400


def test_apply_edits_rejects_out_of_range_page(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=2)

    with pytest.raises(HTTPException) as exc_info:
        pdf_edit_service.apply_edits(file_id, [{"page_number": 5, "rotation": 0}], owner=test_owner)
    assert exc_info.value.status_code == 400


def test_apply_edits_rejects_other_owners_document(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=2)

    with pytest.raises(HTTPException) as exc_info:
        pdf_edit_service.apply_edits(file_id, [{"page_number": 1, "rotation": 0}], owner=f"not_{test_owner}")
    assert exc_info.value.status_code == 403


def test_apply_edits_raises_404_for_unknown_document(test_owner):
    from app.services.pdf_edit_service import pdf_edit_service

    with pytest.raises(HTTPException) as exc_info:
        pdf_edit_service.apply_edits(f"nonexistent_{uuid.uuid4().hex}", [{"page_number": 1, "rotation": 0}], owner=test_owner)
    assert exc_info.value.status_code == 404
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && pytest tests/test_pdf_edit_service.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'app.services.pdf_edit_service'`

- [ ] **Step 3: Create `pdf_edit_service.py`**

Create `backend/app/services/pdf_edit_service.py`:

```python
import io
import logging
from typing import List, Optional

from bson.objectid import ObjectId
from fastapi import HTTPException
from PyPDF2 import PdfReader, PdfWriter

from app.services.file_registry_service import file_registry_service

logger = logging.getLogger(__name__)


class PDFEditService:
    def __init__(self):
        self.registry = file_registry_service
        self.fs = file_registry_service.get_fs()

    def _get_source_bytes(self, file_id: str, owner: str = None) -> bytes:
        metadata = self.registry.get(file_id)
        if not metadata:
            raise HTTPException(status_code=404, detail="Documento não encontrado")

        doc_owner = metadata.get("owner")
        if owner and doc_owner and doc_owner != owner:
            raise HTTPException(status_code=403, detail="Você não tem permissão para editar este documento")

        gridfs_id = metadata.get("file_id") or metadata.get("gridfs_id")
        try:
            grid_out = self.fs.get(ObjectId(gridfs_id))
            return grid_out.read()
        except Exception as e:
            logger.error("Failed to read source PDF %s from GridFS: %s", file_id, e)
            raise HTTPException(status_code=404, detail="Arquivo original não encontrado no armazenamento")

    def _build_pdf(self, content: bytes, pages: List[dict]) -> bytes:
        if not pages:
            raise HTTPException(status_code=400, detail="A nova versão precisa manter pelo menos uma página")

        reader = PdfReader(io.BytesIO(content))
        total_pages = len(reader.pages)
        writer = PdfWriter()

        for spec in pages:
            page_number = spec.get("page_number")
            rotation = spec.get("rotation", 0) or 0

            if not isinstance(page_number, int) or page_number < 1 or page_number > total_pages:
                raise HTTPException(status_code=400, detail=f"Número de página inválido: {page_number}")
            if rotation % 90 != 0:
                raise HTTPException(status_code=400, detail=f"Rotação inválida: {rotation}")

            page = reader.pages[page_number - 1]
            if rotation:
                page = page.rotate(rotation)
            writer.add_page(page)

        out = io.BytesIO()
        writer.write(out)
        return out.getvalue()

    def apply_edits(self, file_id: str, pages: List[dict], owner: str = None) -> bytes:
        content = self._get_source_bytes(file_id, owner=owner)
        return self._build_pdf(content, pages)


pdf_edit_service = PDFEditService()
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && pytest tests/test_pdf_edit_service.py -v`
Expected: PASS (7 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/pdf_edit_service.py backend/tests/test_pdf_edit_service.py
git commit -m "feat: add pdf_edit_service with apply_edits (delete/reorder/rotate/extract)"
```

---

### Task 4: Page thumbnails (`get_page_thumbnails`)

**Files:**
- Modify: `backend/app/services/pdf_edit_service.py`
- Modify: `backend/tests/test_pdf_edit_service.py`

**Interfaces:**
- Consumes: `pdf_edit_service._get_source_bytes` (Task 3).
- Produces: `pdf_edit_service.get_page_thumbnails(file_id: str, owner: str = None) -> dict` — returns `{"page_count": int, "pages": [{"page_number": int, "thumbnail_base64": str}]}`.

- [ ] **Step 1: Write the failing test**

Append to `backend/tests/test_pdf_edit_service.py`:

```python
def test_get_page_thumbnails_returns_one_entry_per_page(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=2)

    result = pdf_edit_service.get_page_thumbnails(file_id, owner=test_owner)

    assert result["page_count"] == 2
    assert len(result["pages"]) == 2
    assert result["pages"][0]["page_number"] == 1
    assert result["pages"][1]["page_number"] == 2
    assert isinstance(result["pages"][0]["thumbnail_base64"], str)
    assert len(result["pages"][0]["thumbnail_base64"]) > 0


def test_get_page_thumbnails_rejects_other_owners_document(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=1)

    with pytest.raises(HTTPException) as exc_info:
        pdf_edit_service.get_page_thumbnails(file_id, owner=f"not_{test_owner}")
    assert exc_info.value.status_code == 403
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && pytest tests/test_pdf_edit_service.py -v -k thumbnails`
Expected: FAIL — `AttributeError: 'PDFEditService' object has no attribute 'get_page_thumbnails'`

- [ ] **Step 3: Implement `get_page_thumbnails`**

In `backend/app/services/pdf_edit_service.py`, add the import and method:

```python
import base64
```

(add next to the existing `import io` line), then add this method to `PDFEditService`, right after `_get_source_bytes`:

```python
    def get_page_thumbnails(self, file_id: str, owner: str = None) -> dict:
        content = self._get_source_bytes(file_id, owner=owner)

        from pdf2image import convert_from_bytes
        try:
            images = convert_from_bytes(content, fmt='jpeg', dpi=60)
        except Exception as e:
            logger.error("Failed to render thumbnails for %s: %s", file_id, e)
            raise HTTPException(status_code=500, detail="Falha ao gerar miniaturas do PDF")

        pages = []
        for i, img in enumerate(images, start=1):
            buf = io.BytesIO()
            img.save(buf, format='JPEG')
            pages.append({
                "page_number": i,
                "thumbnail_base64": base64.b64encode(buf.getvalue()).decode('ascii'),
            })

        return {"page_count": len(pages), "pages": pages}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && pytest tests/test_pdf_edit_service.py -v -k thumbnails`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/pdf_edit_service.py backend/tests/test_pdf_edit_service.py
git commit -m "feat: add page thumbnail generation to pdf_edit_service"
```

---

### Task 5: Word export (`export_to_docx`)

**Files:**
- Modify: `backend/app/services/pdf_edit_service.py`
- Modify: `backend/tests/test_pdf_edit_service.py`

**Interfaces:**
- Consumes: `pdf_edit_service._get_source_bytes`, `pdf_edit_service._build_pdf` (Task 3).
- Produces: `pdf_edit_service.export_to_docx(file_id: str, pages: Optional[List[dict]] = None, owner: str = None) -> bytes` — `pages` is optional; when omitted, the whole original document is converted as-is.

- [ ] **Step 1: Write the failing test**

Append to `backend/tests/test_pdf_edit_service.py`:

```python
def test_export_to_docx_returns_nonempty_bytes(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=1)

    result_bytes = pdf_edit_service.export_to_docx(file_id, owner=test_owner)

    assert isinstance(result_bytes, (bytes, bytearray))
    assert len(result_bytes) > 0


def test_export_to_docx_applies_page_selection(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=3)

    result_bytes = pdf_edit_service.export_to_docx(
        file_id, pages=[{"page_number": 1, "rotation": 0}], owner=test_owner,
    )

    assert isinstance(result_bytes, (bytes, bytearray))
    assert len(result_bytes) > 0


def test_export_to_docx_rejects_other_owners_document(test_owner, cleanup_registry):
    from app.services.pdf_edit_service import pdf_edit_service
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=1)

    with pytest.raises(HTTPException) as exc_info:
        pdf_edit_service.export_to_docx(file_id, owner=f"not_{test_owner}")
    assert exc_info.value.status_code == 403
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && pytest tests/test_pdf_edit_service.py -v -k docx`
Expected: FAIL — `AttributeError: 'PDFEditService' object has no attribute 'export_to_docx'`

- [ ] **Step 3: Implement `export_to_docx`**

Add these imports to the top of `backend/app/services/pdf_edit_service.py`:

```python
import os
import tempfile
```

Add this method to `PDFEditService`, after `apply_edits`:

```python
    def export_to_docx(self, file_id: str, pages: Optional[List[dict]] = None, owner: str = None) -> bytes:
        content = self._get_source_bytes(file_id, owner=owner)
        if pages:
            content = self._build_pdf(content, pages)

        from pdf2docx import Converter

        pdf_tmp_path = None
        docx_tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as pdf_tmp:
                pdf_tmp.write(content)
                pdf_tmp_path = pdf_tmp.name
            docx_tmp_path = pdf_tmp_path[:-4] + ".docx"

            converter = Converter(pdf_tmp_path)
            try:
                converter.convert(docx_tmp_path)
            finally:
                converter.close()

            with open(docx_tmp_path, "rb") as f:
                return f.read()
        finally:
            for path in (pdf_tmp_path, docx_tmp_path):
                if path:
                    try:
                        os.remove(path)
                    except OSError:
                        pass
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && pytest tests/test_pdf_edit_service.py -v -k docx`
Expected: PASS (3 tests)

- [ ] **Step 5: Run the full pdf_edit_service test file**

Run: `cd backend && pytest tests/test_pdf_edit_service.py -v`
Expected: All PASS (12 tests total across Tasks 3-5)

- [ ] **Step 6: Commit**

```bash
git add backend/app/services/pdf_edit_service.py backend/tests/test_pdf_edit_service.py
git commit -m "feat: add Word (.docx) export to pdf_edit_service"
```

---

### Task 6: API endpoints — pages, edit, export-docx

**Files:**
- Modify: `backend/app/api/endpoints/upload.py`
- Test: `backend/tests/api/test_pdf_edit_endpoints.py` (new)
- Test: `backend/tests/api/__init__.py` (new, empty — the `api/` test dir has no `__init__.py` yet)

**Interfaces:**
- Consumes: `pdf_edit_service.get_page_thumbnails`, `pdf_edit_service.apply_edits`, `pdf_edit_service.export_to_docx` (Tasks 3-5); `pdf_service.ingest_bytes` (Task 2).
- Produces:
  - `GET /api/documents/{file_id}/pages` → `200 {"page_count": int, "pages": [{"page_number": int, "thumbnail_base64": str}]}`
  - `POST /api/documents/{file_id}/edit` body `{"filename": str, "pages": [{"page_number": int, "rotation": int}]}` → `200` with the same shape `ingest_bytes` returns (`{"id", "filename", "message", "text_preview", "extracted_data"}`)
  - `POST /api/documents/{file_id}/export-docx` body `{"pages": [{"page_number": int, "rotation": int}] | null}` → `200`, `Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document`, binary body

- [ ] **Step 1: Write the failing tests**

Create `backend/tests/api/__init__.py` (empty file).

Create `backend/tests/api/test_pdf_edit_endpoints.py`:

```python
"""
Endpoint-level coverage for the PDF page editor: thumbnails, save-as-new-version
(edit), and Word export. Uses a real TestClient against the app, with
get_current_user overridden to the test_owner fixture (same identity used by
the seeded document), and llm_service.extract_data monkeypatched so /edit
doesn't depend on a reachable Ollama instance.
"""
import io
import uuid
import pytest
from fastapi.testclient import TestClient
from PyPDF2 import PdfWriter
from app.main import app
from app.core.security import get_current_user
from app.services.file_registry_service import file_registry_service


def _make_pdf_bytes(num_pages=3):
    writer = PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _seed_document(owner, cleanup_registry, num_pages=3):
    content = _make_pdf_bytes(num_pages)
    fs = file_registry_service.get_fs()
    gridfs_id = fs.put(content, filename="seed.pdf")
    file_id = str(gridfs_id)
    cleanup_registry(file_id)
    file_registry_service.register(
        file_id=file_id, filename="seed.pdf", file_hash=f"hash_{uuid.uuid4().hex}",
        text_content="", page_count=num_pages, owner=owner,
    )
    return file_id


@pytest.fixture
def client(test_owner):
    app.dependency_overrides[get_current_user] = lambda: test_owner
    yield TestClient(app)
    app.dependency_overrides.pop(get_current_user, None)


def test_get_pages_returns_thumbnails(client, test_owner, cleanup_registry):
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=2)

    resp = client.get(f"/api/documents/{file_id}/pages")

    assert resp.status_code == 200
    body = resp.json()
    assert body["page_count"] == 2
    assert len(body["pages"]) == 2


def test_edit_creates_new_derived_document(client, test_owner, cleanup_registry, monkeypatch):
    from app.services import pdf_service as pdf_service_module

    async def fake_extract_data(text):
        return None
    monkeypatch.setattr(pdf_service_module.llm_service, "extract_data", fake_extract_data)

    file_id = _seed_document(test_owner, cleanup_registry, num_pages=3)

    resp = client.post(
        f"/api/documents/{file_id}/edit",
        json={"filename": "editado.pdf", "pages": [{"page_number": 1, "rotation": 0}, {"page_number": 2, "rotation": 90}]},
    )

    assert resp.status_code == 200
    body = resp.json()
    new_id = body["id"]
    cleanup_registry(new_id)

    doc = file_registry_service.get(new_id)
    assert doc["derived_from"] == file_id
    assert doc["page_count"] == 2
    assert doc["filename"] == "editado.pdf"


def test_export_docx_returns_file(client, test_owner, cleanup_registry):
    file_id = _seed_document(test_owner, cleanup_registry, num_pages=1)

    resp = client.post(f"/api/documents/{file_id}/export-docx", json={})

    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("application/vnd.openxmlformats")
    assert len(resp.content) > 0


def test_edit_rejects_other_owners_document(client, cleanup_registry):
    other_owner = f"someone_else_{uuid.uuid4().hex[:8]}"
    file_id = _seed_document(other_owner, cleanup_registry, num_pages=2)

    resp = client.post(
        f"/api/documents/{file_id}/edit",
        json={"filename": "x.pdf", "pages": [{"page_number": 1, "rotation": 0}]},
    )

    assert resp.status_code == 403


def test_get_pages_404_for_unknown_document(client):
    resp = client.get(f"/api/documents/nonexistent_{uuid.uuid4().hex}/pages")
    assert resp.status_code == 404
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && pytest tests/api/test_pdf_edit_endpoints.py -v`
Expected: FAIL — `404 Not Found` on the new routes (they don't exist yet).

- [ ] **Step 3: Add the endpoints**

In `backend/app/api/endpoints/upload.py`, add these imports at the top (after the existing `from app.services.pdf_service import pdf_service` line):

```python
import io
from typing import Optional
from pydantic import BaseModel
from fastapi.responses import StreamingResponse
from app.services.pdf_edit_service import pdf_edit_service
```

Add these Pydantic request models right after `router = APIRouter()`:

```python
class PageSpec(BaseModel):
    page_number: int
    rotation: int = 0


class EditPagesRequest(BaseModel):
    filename: str
    pages: List[PageSpec]


class ExportDocxRequest(BaseModel):
    pages: Optional[List[PageSpec]] = None
```

Add these three routes at the end of the file (after `delete_document`):

```python
@router.get("/documents/{file_id}/pages")
async def get_document_pages(file_id: str, current_user: str = Depends(get_current_user)):
    try:
        return pdf_edit_service.get_page_thumbnails(file_id, owner=current_user)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/documents/{file_id}/edit")
async def edit_document_pages(file_id: str, body: EditPagesRequest, current_user: str = Depends(get_current_user)):
    try:
        pages = [p.dict() for p in body.pages]
        new_pdf_bytes = pdf_edit_service.apply_edits(file_id, pages, owner=current_user)
        result = await pdf_service.ingest_bytes(
            new_pdf_bytes, body.filename, owner=current_user,
            derived_from=file_id, edit_ops=pages,
        )
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/documents/{file_id}/export-docx")
async def export_document_docx(file_id: str, body: ExportDocxRequest, current_user: str = Depends(get_current_user)):
    try:
        pages = [p.dict() for p in body.pages] if body.pages else None
        docx_bytes = pdf_edit_service.export_to_docx(file_id, pages, owner=current_user)
        return StreamingResponse(
            io.BytesIO(docx_bytes),
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename="{file_id}.docx"'},
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && pytest tests/api/test_pdf_edit_endpoints.py -v`
Expected: PASS (5 tests)

- [ ] **Step 5: Run the full backend test suite**

Run: `cd backend && pytest tests/ -v`
Expected: All tests PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/app/api/endpoints/upload.py backend/tests/api/__init__.py backend/tests/api/test_pdf_edit_endpoints.py
git commit -m "feat: add /documents/{id}/pages, /edit, /export-docx endpoints"
```

---

### Task 7: `PdfPageEditorModal` frontend component

**Files:**
- Create: `frontend/src/components/PdfPageEditorModal.jsx`

**Interfaces:**
- Consumes: `apiFetch(path, options)` from `frontend/src/api.js`; `ConfirmDialog`-style modal-over-backdrop pattern from `frontend/src/components/ConfirmDialog.jsx`.
- Produces: `export default function PdfPageEditorModal({ open, fileId, filename, onClose, onSaved })` — a controlled modal component (same control pattern as `ConfirmDialog`: parent owns `open`/`fileId` state).

- [ ] **Step 1: Create the component**

Create `frontend/src/components/PdfPageEditorModal.jsx`:

```jsx
import React, { useEffect, useState } from 'react';
import { X, Trash2, RotateCw, Loader2, Save, FileDown, GripVertical } from 'lucide-react';
import { toast } from 'react-toastify';
import { apiFetch } from '../api';
import ConfirmDialog from './ConfirmDialog';

/**
 * Thumbnail-grid PDF page editor. Controlled like ConfirmDialog: parent owns
 * `open`/`fileId` and re-mounts this with a fresh fileId per document.
 * Lets the user delete, reorder, and rotate pages, then either save the
 * result as a brand-new document (linked via derived_from) or export it
 * straight to a .docx download - the original document is never touched.
 */
export default function PdfPageEditorModal({ open, fileId, filename, onClose, onSaved }) {
    const [pages, setPages] = useState([]); // [{ page_number, thumbnail_base64, rotation }]
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [newFilename, setNewFilename] = useState('');
    const [dragIndex, setDragIndex] = useState(null);
    const [confirmingSave, setConfirmingSave] = useState(false);

    useEffect(() => {
        if (!open || !fileId) return;
        setNewFilename(filename ? filename.replace(/\.pdf$/i, '') + '_editado.pdf' : 'documento_editado.pdf');
        setLoading(true);
        apiFetch(`/api/documents/${fileId}/pages`)
            .then(async (res) => {
                if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || 'Falha ao carregar páginas');
                return res.json();
            })
            .then((data) => {
                setPages(data.pages.map((p) => ({ ...p, rotation: 0, keep: true })));
            })
            .catch((err) => {
                toast.error(err.message || 'Erro ao carregar páginas do documento');
                onClose();
            })
            .finally(() => setLoading(false));
    }, [open, fileId]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!open) return null;

    const toggleKeep = (idx) => {
        setPages((prev) => prev.map((p, i) => (i === idx ? { ...p, keep: !p.keep } : p)));
    };

    const rotatePage = (idx) => {
        setPages((prev) => prev.map((p, i) => (i === idx ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
    };

    const onDragStart = (idx) => setDragIndex(idx);
    const onDragOver = (e) => e.preventDefault();
    const onDrop = (idx) => {
        if (dragIndex === null || dragIndex === idx) return;
        setPages((prev) => {
            const next = [...prev];
            const [moved] = next.splice(dragIndex, 1);
            next.splice(idx, 0, moved);
            return next;
        });
        setDragIndex(null);
    };

    const keptPages = () => pages.filter((p) => p.keep).map((p) => ({ page_number: p.page_number, rotation: p.rotation }));

    const requestSave = () => {
        const selected = keptPages();
        if (selected.length === 0) {
            toast.error('Mantenha pelo menos uma página.');
            return;
        }
        const hasRemovedPages = pages.some((p) => !p.keep);
        if (hasRemovedPages) {
            setConfirmingSave(true);
        } else {
            handleSave();
        }
    };

    const handleSave = async () => {
        setConfirmingSave(false);
        const selected = keptPages();
        if (selected.length === 0) {
            toast.error('Mantenha pelo menos uma página.');
            return;
        }
        setSaving(true);
        try {
            const res = await apiFetch(`/api/documents/${fileId}/edit`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ filename: newFilename, pages: selected }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.detail || 'Falha ao salvar nova versão');
            toast.success('Nova versão salva com sucesso!');
            onSaved();
            onClose();
        } catch (err) {
            toast.error(err.message || 'Erro ao salvar nova versão');
        } finally {
            setSaving(false);
        }
    };

    const handleExportDocx = async () => {
        const selected = keptPages();
        if (selected.length === 0) {
            toast.error('Mantenha pelo menos uma página.');
            return;
        }
        setExporting(true);
        try {
            const res = await apiFetch(`/api/documents/${fileId}/export-docx`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pages: selected }),
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.detail || 'Falha ao exportar para Word');
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = newFilename.replace(/\.pdf$/i, '') + '.docx';
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            toast.success('Word exportado com sucesso!');
        } catch (err) {
            toast.error(err.message || 'Erro ao exportar para Word');
        } finally {
            setExporting(false);
        }
    };

    const keptCount = pages.filter((p) => p.keep).length;

    return (
        <div
            role="presentation"
            onClick={onClose}
            style={{
                position: 'fixed', inset: 0, zIndex: 1000,
                background: 'rgba(0,0,0,0.5)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                padding: '1.5rem',
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                onClick={(e) => e.stopPropagation()}
                className="glass-panel"
                style={{ width: '100%', maxWidth: '900px', maxHeight: '85vh', display: 'flex', flexDirection: 'column', padding: '1.75rem' }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Editar páginas — {filename}</h3>
                    <button onClick={onClose} className="btn-secondary" style={{ padding: '0.4rem' }} aria-label="Fechar">
                        <X size={18} />
                    </button>
                </div>

                {loading && (
                    <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem', color: 'var(--text-muted)', gap: '0.75rem' }}>
                        <Loader2 className="spinner" size={22} /> Carregando páginas...
                    </div>
                )}

                {!loading && (
                    <div style={{
                        display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
                        gap: '0.75rem', overflowY: 'auto', padding: '0.5rem', flex: 1,
                    }}>
                        {pages.map((p, idx) => (
                            <div
                                key={p.page_number}
                                draggable
                                onDragStart={() => onDragStart(idx)}
                                onDragOver={onDragOver}
                                onDrop={() => onDrop(idx)}
                                style={{
                                    border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)',
                                    padding: '0.5rem', position: 'relative', cursor: 'grab',
                                    opacity: p.keep ? 1 : 0.35,
                                    background: 'rgba(255,255,255,0.02)',
                                }}
                            >
                                <div style={{ position: 'absolute', top: 4, left: 4, color: 'var(--text-muted)' }}>
                                    <GripVertical size={14} />
                                </div>
                                <img
                                    src={`data:image/jpeg;base64,${p.thumbnail_base64}`}
                                    alt={`Página ${p.page_number}`}
                                    style={{
                                        width: '100%', display: 'block', borderRadius: '4px',
                                        transform: `rotate(${p.rotation}deg)`,
                                    }}
                                />
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.4rem' }}>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Pág. {p.page_number}</span>
                                    <div style={{ display: 'flex', gap: '0.25rem' }}>
                                        <button
                                            onClick={() => rotatePage(idx)}
                                            className="btn-secondary"
                                            style={{ padding: '0.3rem' }}
                                            title="Girar 90°"
                                            aria-label={`Girar página ${p.page_number}`}
                                        >
                                            <RotateCw size={14} />
                                        </button>
                                        <button
                                            onClick={() => toggleKeep(idx)}
                                            className="btn-secondary"
                                            style={{ padding: '0.3rem', color: p.keep ? 'var(--error)' : 'var(--text-secondary)' }}
                                            title={p.keep ? 'Remover página' : 'Restaurar página'}
                                            aria-label={p.keep ? `Remover página ${p.page_number}` : `Restaurar página ${p.page_number}`}
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {!loading && (
                    <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                            <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                                {keptCount} de {pages.length} páginas mantidas
                            </span>
                            <input
                                type="text"
                                value={newFilename}
                                onChange={(e) => setNewFilename(e.target.value)}
                                placeholder="Nome do novo arquivo"
                                style={{
                                    flex: 1, marginLeft: '1rem', padding: '0.5rem 0.75rem',
                                    borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)',
                                    background: 'rgba(0,0,0,0.2)', color: 'var(--text-primary)',
                                }}
                            />
                        </div>
                        <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
                            <button onClick={handleExportDocx} className="btn-secondary" disabled={exporting || saving}>
                                {exporting ? <Loader2 className="spinner" size={16} /> : <FileDown size={16} />} Exportar Word
                            </button>
                            <button onClick={requestSave} className="btn-primary" disabled={saving || exporting}>
                                {saving ? <Loader2 className="spinner" size={16} /> : <Save size={16} />} Salvar como nova versão
                            </button>
                        </div>
                    </div>
                )}

                <ConfirmDialog
                    open={confirmingSave}
                    title="Confirmar páginas removidas"
                    message={`${pages.length - keptCount} página(s) serão removidas na nova versão. O documento original não será alterado. Deseja continuar?`}
                    danger
                    confirmLabel="Salvar nova versão"
                    onConfirm={handleSave}
                    onCancel={() => setConfirmingSave(false)}
                />
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Verify the file has no syntax errors**

Run: `cd frontend && npx eslint src/components/PdfPageEditorModal.jsx`
Expected: No errors (warnings about inline styles, if any, are consistent with the rest of the codebase and can be ignored — `ExtractedDataSection.jsx` and `ConfirmDialog.jsx` use the same inline-style pattern).

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/PdfPageEditorModal.jsx
git commit -m "feat: add PdfPageEditorModal component"
```

---

### Task 8: Wire the editor into `ExtractedDataSection`

**Files:**
- Modify: `frontend/src/components/ExtractedDataSection.jsx`

**Interfaces:**
- Consumes: `PdfPageEditorModal` (Task 7).

- [ ] **Step 1: Add the edit button, badge, and modal wiring**

In `frontend/src/components/ExtractedDataSection.jsx`, update the imports (line 1-5):

```jsx
import React, { useEffect, useState } from 'react';
import { Database, Trash2, RefreshCw, AlertTriangle, Loader2, Pencil } from 'lucide-react';
import { toast } from 'react-toastify';
import { apiFetch } from '../api';
import ConfirmDialog from './ConfirmDialog';
import PdfPageEditorModal from './PdfPageEditorModal';
```

Add editor state right after the existing `pendingAction` state (after line 14, `const [pendingAction, setPendingAction] = useState(null);`):

```jsx
    const [editingFile, setEditingFile] = useState(null); // { file_id, filename }
```

Add a helper to resolve a row's canonical id (matches the existing `handleDelete` call site's `row.file_id || row.gridfs_id || row._id`), right after `handleDelete`:

```jsx
    const openEditor = (row) => {
        setEditingFile({ file_id: row.file_id || row.gridfs_id || row._id, filename: row.filename });
    };
```

In the table body, replace the "Ações" cell (the `<td>` containing the delete button, currently lines 137-147) with:

```jsx
                                <td style={{ padding: '15px 20px', textAlign: 'center' }}>
                                    <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center' }}>
                                        {row.source_type === 'upload' && (
                                            <button
                                                onClick={() => openEditor(row)}
                                                className="btn-secondary"
                                                style={{ padding: '0.5rem', borderColor: 'transparent' }}
                                                title="Editar Páginas"
                                                aria-label={`Editar páginas do arquivo ${row.filename}`}
                                            >
                                                <Pencil size={18} />
                                            </button>
                                        )}
                                        <button
                                            onClick={() => handleDelete(row.file_id || row.gridfs_id || row._id)}
                                            className="btn-secondary"
                                            style={{ padding: '0.5rem', color: 'var(--error)', borderColor: 'transparent' }}
                                            title="Excluir Arquivo"
                                            aria-label={`Excluir arquivo ${row.filename}`}
                                        >
                                            <Trash2 size={18} />
                                        </button>
                                    </div>
                                </td>
```

Also update the "Arquivo" cell (currently `<td style={{ padding: '15px 20px', color: 'var(--text-primary)', fontWeight: '500' }}>{row.filename}</td>`, line 113) to show the derived-from badge:

```jsx
                                <td style={{ padding: '15px 20px', color: 'var(--text-primary)', fontWeight: '500' }}>
                                    {row.filename}
                                    {row.derived_from && (
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 400, marginTop: '0.2rem' }}>
                                            editado de outro documento
                                        </div>
                                    )}
                                </td>
```

Finally, render the modal at the end of the component, right after the existing `<ConfirmDialog .../>` block (before the closing `</div>` of the top-level `tab-content` div):

```jsx
            <PdfPageEditorModal
                open={!!editingFile}
                fileId={editingFile?.file_id}
                filename={editingFile?.filename}
                onClose={() => setEditingFile(null)}
                onSaved={loadExtracted}
            />
```

- [ ] **Step 2: Verify the file has no syntax errors**

Run: `cd frontend && npx eslint src/components/ExtractedDataSection.jsx`
Expected: No errors.

- [ ] **Step 3: Manual verification in the browser**

Run: `docker-compose up -d` (or the project's usual dev-start command — check `scripts/README.md` if unsure) then open the app, log in, and:
1. Go to "Dados Estruturados", confirm a lápis (edit) icon appears next to the trash icon only for rows with `Origem = "Upload de PDF"`.
2. Click it, confirm the modal opens with a loading spinner, then shows one thumbnail per page.
3. Uncheck (delete) a page via its trash icon — its thumbnail should dim.
4. Drag a thumbnail to a new position — order should update.
5. Click the rotate icon on a page — its thumbnail should visually rotate 90°.
6. Click "Salvar como nova versão" — confirm a success toast appears, the modal closes, and a new row appears in the table with the "editado de outro documento" badge and the new filename, with the correct reduced page count.
7. Re-open the editor on a (different) document and click "Exportar Word" — confirm a `.docx` file downloads and opens correctly in Word/LibreOffice, containing only the selected/reordered pages.
8. Confirm the original document row is untouched (same filename, no badge, unchanged page count) throughout.

Expected: All 8 checks pass with no console errors.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/ExtractedDataSection.jsx
git commit -m "feat: wire PDF page editor into Dados Estruturados table"
```

---

## Post-Plan Note

Editing the *content*/text inside a page (as opposed to organizing whole pages) was explicitly descoped during brainstorming — see "O que NÃO cobre" in the conversation and the design spec's scope section. If that's needed later, it requires a separate design (likely: export to Word, edit externally, re-upload as a new document).
