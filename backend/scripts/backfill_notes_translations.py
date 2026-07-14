"""
One-off backfill: registers/indexes notes and completed translations that
were created before this feature shipped, so they join "Dados Estruturados"
and become chat/search-answerable without waiting for an edit/re-translation.
Idempotent - safe to re-run (register_content upserts on the same file_id).
"""
import sys
import tempfile
from pathlib import Path
from bson.objectid import ObjectId

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # run from backend/scripts/, imports need backend/ on sys.path

from app.services.pdf_service import pdf_service
from app.services.file_registry_service import file_registry_service
from app.services.translator_service import extract_text_from_docx


def backfill_notes():
    print("\n=== Notes ===")
    notes = file_registry_service.db["notes"]
    docs = list(notes.find({}))
    print(f"Found {len(docs)} notes.")
    for i, doc in enumerate(docs):
        note_id = str(doc["_id"])
        title = doc.get("title") or "Nota sem título"
        content = doc.get("content", "")
        owner = doc.get("owner")
        print(f"[{i+1}/{len(docs)}] {title}")
        try:
            pdf_service.register_content(
                file_id=note_id, filename=title, content=content,
                owner=owner, source_type="note",
            )
            print("  - OK")
        except Exception as e:
            print(f"  - ERROR {e}")


def backfill_translations():
    print("\n=== Translations ===")
    tasks = file_registry_service.db["translation_tasks"]
    fs = file_registry_service.get_fs()
    docs = list(tasks.find({"status": "completed", "grid_id": {"$exists": True}}))
    print(f"Found {len(docs)} completed translations.")
    for i, doc in enumerate(docs):
        grid_id = doc.get("grid_id")
        filename = doc.get("filename") or "documento"
        source_file_id = doc.get("source_file_id")
        owner = doc.get("owner")
        print(f"[{i+1}/{len(docs)}] traduzido_{filename}.docx")
        try:
            grid_out = fs.get(ObjectId(grid_id))
            with tempfile.NamedTemporaryFile(suffix=".docx", delete=False) as tmp:
                tmp.write(grid_out.read())
                tmp_path = tmp.name
            try:
                text = extract_text_from_docx(tmp_path)
                source_meta = file_registry_service.get(source_file_id) or {} if source_file_id else {}
                pdf_service.register_content(
                    file_id=str(grid_id),
                    filename=f"traduzido_{filename}.docx",
                    content=text,
                    owner=owner,
                    source_type="translation",
                    page_count=source_meta.get("page_count", 1),
                )
                print("  - OK")
            finally:
                Path(tmp_path).unlink(missing_ok=True)
        except Exception as e:
            print(f"  - ERROR {e}")


if __name__ == "__main__":
    backfill_notes()
    backfill_translations()
    print("\nBackfill complete. Re-run any time - register_content upserts on file_id.")
