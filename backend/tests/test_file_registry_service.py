"""
Integration tests against the real MongoDB the backend already depends on
(via file_registry_service's module-level singleton) - this codebase's
services are DB-coupled singletons instantiated at import time, so mocking
them out is more effort than it's worth versus running against the real dev
stack docker-compose already provides. Every test uses a random file_id/
owner and cleans up after itself.
"""
import uuid
import pytest
from app.services.file_registry_service import file_registry_service
from app.models.domain.file import FileStatus


def _fid():
    return f"test_{uuid.uuid4().hex}"


def test_register_with_owner_persists_owner_field(test_owner, cleanup_registry):
    file_id = cleanup_registry(_fid())
    doc = file_registry_service.register(
        file_id=file_id, filename="doc.md", text_content="conteudo",
        owner=test_owner, source_type="note",
    )
    assert doc["owner"] == test_owner

    stored = file_registry_service.collection.find_one({"file_id": file_id})
    assert stored["owner"] == test_owner


def test_register_without_owner_omits_the_field_entirely(cleanup_registry):
    """Regression test for the bug found during this session's own testing:
    writing `"owner": None` made owner_filter($exists check) hide the
    record from every user. The field must be ABSENT, not null."""
    file_id = cleanup_registry(_fid())
    file_registry_service.register(
        file_id=file_id, filename="traduzido_x.docx", text_content="conteudo",
        owner=None, source_type="translation",
    )

    stored = file_registry_service.collection.find_one({"file_id": file_id})
    assert "owner" not in stored


def test_register_defaults_source_type_to_upload(cleanup_registry):
    file_id = cleanup_registry(_fid())
    doc = file_registry_service.register(
        file_id=file_id, filename="upload.pdf", text_content="x", owner="someone",
    )
    assert doc["source_type"] == "upload"


def test_get_finds_by_canonical_file_id(test_owner, cleanup_registry):
    file_id = cleanup_registry(_fid())
    file_registry_service.register(
        file_id=file_id, filename="doc.md", text_content="x", owner=test_owner,
    )
    found = file_registry_service.get(file_id)
    assert found is not None
    assert found["file_id"] == file_id


def test_get_returns_none_for_unknown_id():
    assert file_registry_service.get(f"does_not_exist_{uuid.uuid4().hex}") is None


def test_update_status_sets_status_and_extra_fields(test_owner, cleanup_registry):
    file_id = cleanup_registry(_fid())
    file_registry_service.register(
        file_id=file_id, filename="doc.md", text_content="x", owner=test_owner,
    )
    file_registry_service.update_status(file_id, FileStatus.READY, store_status={"elasticsearch": "ok"})

    doc = file_registry_service.get(file_id)
    assert doc["status"] == "ready"
    assert doc["store_status"] == {"elasticsearch": "ok"}


def test_delete_skips_gridfs_for_non_upload_source_type(test_owner):
    """notes/translations have no real GridFS blob behind their file_id - a
    non-ObjectId-shaped file_id (like a note's Mongo _id string still is,
    but a synthetic test id here) must not blow up trying to delete a
    GridFS file that never existed."""
    file_id = _fid()  # not a valid ObjectId on purpose
    file_registry_service.register(
        file_id=file_id, filename="nota.md", text_content="x",
        owner=test_owner, source_type="note",
    )
    file_registry_service.delete(file_id)  # must not raise
    assert file_registry_service.get(file_id) is None
