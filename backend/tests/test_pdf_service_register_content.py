"""
Covers the notes/translations integration built this session:
pdf_service.register_content() (upsert + index) and get_all_extracted_data()'s
source_type branching that makes them show up correctly in "Dados
Estruturados" instead of the misleading upload-pipeline placeholder.
"""
import uuid
import pytest
from app.services.pdf_service import pdf_service
from app.services.file_registry_service import file_registry_service


def _fid():
    return f"test_{uuid.uuid4().hex}"


def test_register_content_creates_a_registry_entry(test_owner, cleanup_registry):
    file_id = cleanup_registry(_fid())
    result = pdf_service.register_content(
        file_id=file_id, filename="Nota de teste", content="conteudo de teste",
        owner=test_owner, source_type="note",
    )
    assert result["file_id"] == file_id
    assert file_registry_service.get(file_id) is not None


def test_register_content_upserts_on_second_call(test_owner, cleanup_registry):
    """A note edit calls register_content again with the same file_id - must
    update in place, not create a duplicate registry row."""
    file_id = cleanup_registry(_fid())
    pdf_service.register_content(
        file_id=file_id, filename="Titulo v1", content="v1", owner=test_owner, source_type="note",
    )
    pdf_service.register_content(
        file_id=file_id, filename="Titulo v2", content="v2", owner=test_owner, source_type="note",
    )

    assert file_registry_service.collection.count_documents({"file_id": file_id}) == 1
    doc = file_registry_service.get(file_id)
    assert doc["filename"] == "Titulo v2"
    assert doc["text_content"] == "v2"


def test_register_content_skips_indexing_empty_content(test_owner, cleanup_registry):
    """An empty note (no content yet) shouldn't be sent through the
    ES/Qdrant/Neo4j indexing pipeline - nothing meaningful to embed/index."""
    file_id = cleanup_registry(_fid())
    result = pdf_service.register_content(
        file_id=file_id, filename="Nota vazia", content="   ", owner=test_owner, source_type="note",
    )
    assert result["index_status"] == {}


def test_extracted_data_shows_preview_for_notes_not_upload_placeholder(test_owner, cleanup_registry):
    file_id = cleanup_registry(_fid())
    pdf_service.register_content(
        file_id=file_id, filename="Nota com conteudo", content="Este e o texto da nota de teste.",
        owner=test_owner, source_type="note",
    )

    rows = pdf_service.get_all_extracted_data(owner=test_owner)
    row = next(r for r in rows if r["file_id"] == file_id)
    assert row["source_type"] == "note"
    assert row["data"] == {"preview": "Este e o texto da nota de teste."}
    # The upload-pipeline placeholder must never leak onto non-upload rows.
    assert row["data"] != {"status": "Processando ou Dados não extraídos"}


def test_extracted_data_owner_isolation(test_owner, cleanup_registry):
    """A note registered under one owner must not appear in another owner's
    'Dados Estruturados' - this is the exact bug class the owner_filter /
    explicit-None-owner fix this session was about."""
    file_id = cleanup_registry(_fid())
    pdf_service.register_content(
        file_id=file_id, filename="Nota privada", content="segredo",
        owner=test_owner, source_type="note",
    )

    other_owner_rows = pdf_service.get_all_extracted_data(owner=f"not_{test_owner}")
    assert all(r["file_id"] != file_id for r in other_owner_rows)

    own_rows = pdf_service.get_all_extracted_data(owner=test_owner)
    assert any(r["file_id"] == file_id for r in own_rows)
