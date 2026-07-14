"""
owner_filter() (app/core/security.py) decides whose documents are visible to
whom. Getting this wrong either leaks data across users or silently hides
documents from their own owner - both bugs already happened once this
session (file_registry_service.register writing an explicit `owner: None`
that owner_filter's $exists check didn't match), so this behavior is worth
locking down.
"""
from app.core.security import owner_filter


def test_no_owner_returns_empty_filter():
    # An empty filter means "no restriction" - used internally/admin-side.
    assert owner_filter(None) == {}
    assert owner_filter("") == {}


def test_owner_filter_matches_own_docs_or_missing_owner_field():
    result = owner_filter("alice")
    assert result == {"$or": [{"owner": "alice"}, {"owner": {"$exists": False}}]}


def test_owner_filter_does_not_special_case_null_owner():
    """Documents an explicit invariant: owner_filter matches a MISSING field,
    not an explicit `owner: None` value. Callers (file_registry_service,
    register_content, etc.) must omit the `owner` key entirely for
    ownerless/legacy records - writing `"owner": None` makes the record
    invisible to everyone, which is the bug fixed earlier this session."""
    result = owner_filter("alice")
    or_clauses = result["$or"]
    assert {"owner": {"$exists": False}} in or_clauses
    assert {"owner": None} not in or_clauses
