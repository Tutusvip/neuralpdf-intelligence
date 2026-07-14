import uuid
import pytest


@pytest.fixture
def test_owner():
    """A unique owner string per test, so tests never collide with each
    other or with real data, and cleanup only ever touches what a test
    itself created."""
    return f"test_user_{uuid.uuid4().hex[:10]}"


@pytest.fixture
def cleanup_registry():
    """Deletes any pdf_metadata/structured_data docs created under the given
    file_ids after the test runs (registered via cleanup_registry(file_id)),
    regardless of whether the test passed or failed."""
    from app.services.file_registry_service import file_registry_service

    file_ids = []

    def _register(file_id):
        file_ids.append(file_id)
        return file_id

    yield _register

    for file_id in file_ids:
        try:
            file_registry_service.delete(file_id)
        except Exception:
            pass
        try:
            file_registry_service.db["structured_data"].delete_many({"file_id": file_id})
        except Exception:
            pass
