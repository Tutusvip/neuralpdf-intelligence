import hashlib
import io
import json
import logging
from datetime import datetime
from fastapi import UploadFile, HTTPException
from PyPDF2 import PdfReader
from pdf2image import convert_from_bytes
from bson.objectid import ObjectId
from app.core.security import owner_filter
from app.services.search_service import search_service
from app.services.llm_service import llm_service
from app.services.file_registry_service import file_registry_service
from app.models.domain.file import FileStatus

MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024  # 50MB, mesmo limite anunciado no frontend
logger = logging.getLogger(__name__)


class PDFService:
    def __init__(self):
        self.registry = file_registry_service
        self.fs = file_registry_service.get_fs()
        self.collection = file_registry_service.collection
        self.db = file_registry_service.db
        self.structured_collection = self.db['structured_data']

    async def process_pdf(self, file: UploadFile, owner: str = None):
        logger.info("Starting processing of %s", file.filename)
        # Read file content
        content = await file.read()
        logger.info("File read: %d bytes", len(content))

        if len(content) > MAX_UPLOAD_SIZE_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"Arquivo excede o limite de {MAX_UPLOAD_SIZE_BYTES // (1024*1024)}MB"
            )

        # Calculate Hash
        file_hash = hashlib.sha256(content).hexdigest()

        # Check Duplicate
        if self.registry.find_by_hash(file_hash):
            logger.info("Skipping %s: duplicate found", file.filename)
            raise HTTPException(status_code=400, detail="File already exists")

        # Extract Text
        try:
            if file.filename.lower().endswith('.md'):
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
        if not file.filename.lower().endswith('.md'):
            try:
                images = convert_from_bytes(content, first_page=1, last_page=1, fmt='jpeg')
                if images:
                    img_byte_arr = io.BytesIO()
                    images[0].save(img_byte_arr, format='JPEG')
                    cover_id = self.fs.put(img_byte_arr.getvalue(), filename=f"{file.filename}_cover.jpg")
                    logger.info("Cover image generated for %s", file.filename)
            except Exception as e:
                logger.warning("Failed to extract cover for %s: %s", file.filename, e)

        # Store in GridFS
        file_id = self.fs.put(content, filename=file.filename)
        logger.info("Stored in GridFS with ID: %s", file_id)

        # Store Metadata (canonical file_id == stringified GridFS id)
        metadata = self.registry.register(
            file_id=str(file_id),
            filename=file.filename,
            file_hash=file_hash,
            cover_id=cover_id,
            text_content=text,
            page_count=page_count,
            owner=owner,
        )

        index_status = self._index_all(str(file_id), file.filename, text, metadata)

        # Extract Structured Data
        extracted_data = await llm_service.extract_data(text)
        logger.info("LLM extraction complete for %s", file.filename)
        
        if extracted_data:
            if isinstance(extracted_data, str):
                try:
                    extracted_data = json.loads(extracted_data)
                except:
                    pass
            
            self.structured_collection.insert_one({
                "file_id": str(file_id),
                "filename": file.filename,
                "upload_date": datetime.utcnow(),
                "data": extracted_data,
                "owner": owner
            })
            logger.info("Structured data stored for %s", file.filename)

        logger.info("Processing of %s finished successfully", file.filename)
        return {"id": str(file_id), "filename": file.filename, "message": "Uploaded successfully", "text_preview": text[:100], "extracted_data": extracted_data}

    def _index_all(self, file_id: str, filename: str, content: str, metadata: dict) -> dict:
        """Indexes into Elasticsearch / Neo4j / Qdrant — track per-service outcome
        (saga-lite: no automatic retry job, but a partial failure is now
        visible on the document instead of only printed to stdout). Shared by
        process_pdf (uploads) and register_content (notes/translations)."""
        clean_metadata = {k: v for k, v in metadata.items() if k != "_id"}
        index_status = {}

        try:
            search_service.index_document(
                doc_id=file_id,
                filename=filename,
                content=content,
                metadata=clean_metadata
            )
            index_status["elasticsearch"] = "ok"
        except Exception as e:
            logger.error("Failed to index %s in Elasticsearch: %s", filename, e)
            index_status["elasticsearch"] = "error"

        try:
            from app.services.graph_service import graph_service
            graph_service.index_document(file_id, filename, clean_metadata)
            index_status["neo4j"] = "ok"
        except Exception as e:
            logger.error("Failed to index %s in Neo4j: %s", filename, e)
            index_status["neo4j"] = "error"

        try:
            from app.services.vector_service import vector_service
            vector_service.index_document(file_id, filename, content, clean_metadata)
            index_status["qdrant"] = "ok"
        except Exception as e:
            logger.error("Failed to index %s in Qdrant: %s", filename, e)
            index_status["qdrant"] = "error"

        overall_status = FileStatus.READY if all(v == "ok" for v in index_status.values()) else FileStatus.PARTIAL
        self.registry.update_status(file_id, overall_status, store_status=index_status)
        return index_status

    def register_content(
        self,
        *,
        file_id: str,
        filename: str,
        content: str,
        owner: str = None,
        source_type: str,
        page_count: int = 1,
        cover_id=None,
        file_hash: str = None,
    ) -> dict:
        """Generalized version of process_pdf's registry+index tail, for
        content that doesn't come from the /upload flow (notes, completed
        translations). Upserts: creates the pdf_metadata record on first
        call, updates it on subsequent calls (note edits) using the same
        file_id, so notes/translations become searchable/chat-answerable and
        show up in 'Dados Estruturados' without duplicating index_document/
        update_status plumbing that process_pdf already owns."""
        existing = self.registry.get(file_id)
        if existing:
            self.registry.update_status(
                file_id, FileStatus.READY,
                filename=filename, text_content=content, source_type=source_type,
            )
            metadata = {**existing, "filename": filename, "text_content": content, "source_type": source_type}
        else:
            metadata = self.registry.register(
                file_id=file_id, filename=filename, file_hash=file_hash,
                cover_id=cover_id, text_content=content, page_count=page_count,
                owner=owner, source_type=source_type,
            )
        index_status = self._index_all(file_id, filename, content, metadata) if content.strip() else {}
        return {"file_id": file_id, "index_status": index_status}

    def record_extraction(self, file_id: str, extraction_type: str, data: dict, owner: str = None):
        """Write-back hook for the v1 agentic extraction pipeline
        (api/v1/endpoints/extraction.py), which previously ran fully isolated
        from get_all_extracted_data/structured_data."""
        meta = self.registry.get(file_id)
        self.structured_collection.update_one(
            {"file_id": file_id},
            {"$set": {
                "file_id": file_id,
                "filename": (meta or {}).get("filename"),
                "upload_date": datetime.utcnow(),
                "data": data,
                "extraction_type": extraction_type,
                "owner": owner or (meta or {}).get("owner"),
            }},
            upsert=True,
        )

    def get_all_extracted_data(self, owner: str = None):
        """Retrieve all records, favoring structured data but falling back to metadata."""
        try:
            ofilter = owner_filter(owner)
            # 1. Get all from metadata (this is our source of truth for files)
            metadata_cursor = self.collection.find(ofilter).sort("upload_date", -1)
            metadata_docs = {(doc.get("file_id") or doc.get("gridfs_id")): doc for doc in metadata_cursor}

            # 2. Get all structured data
            structured_cursor = self.structured_collection.find(ofilter)
            structured_data = {doc.get("file_id"): doc for doc in structured_cursor}
            
            results = []
            # We iterate over metadata because every file must have metadata
            for grid_id, meta in metadata_docs.items():
                if not meta:
                    continue
                    
                # Merge structured data if it exists
                struct = structured_data.get(grid_id, {})
                
                # Robust fallback for upload_date
                upload_date = struct.get("upload_date") or meta.get("upload_date") or datetime.utcnow()

                source_type = meta.get("source_type", "upload")
                if source_type == "upload":
                    data = struct.get("data") or {"status": "Processando ou Dados não extraídos"}
                else:
                    data = {"preview": (meta.get("text_content") or "")[:500]}

                results.append({
                    "file_id": grid_id,
                    "_id": str(meta.get("_id")),
                    "filename": meta.get("filename"),
                    "upload_date": upload_date,
                    "source_type": source_type,
                    "data": data,
                })
                
            # Final sorting safely
            return sorted(results, key=lambda x: str(x['upload_date']), reverse=True)
            
        except Exception as e:
            logger.exception("CRITICAL ERROR in get_all_extracted_data: %s", e)
            raise e
    
    def delete_document(self, file_id, owner: str = None):
        try:
            # Canonical lookup (file_registry_service falls back to gridfs_id /
            # legacy _id match internally for pre-migration records - #TODO
            # remove that fallback once backend/migrate_file_id.py backfill is
            # confirmed complete for all files).
            metadata = self.registry.get(file_id)
            structured = self.structured_collection.find_one({"file_id": file_id})

            if not metadata and not structured:
                raise HTTPException(status_code=404, detail="Documento não encontrado")

            # Normalize to the canonical id in case the argument was a pre-migration id
            canonical_id = (metadata or {}).get("file_id") or (metadata or {}).get("gridfs_id") \
                or (structured or {}).get("file_id") or file_id

            doc_owner = (metadata or {}).get("owner") or (structured or {}).get("owner")
            if owner and doc_owner and doc_owner != owner:
                raise HTTPException(status_code=403, detail="Você não tem permissão para excluir este documento")

            # 1+2. Delete from GridFS + registry (pdf_metadata)
            self.registry.delete(canonical_id)

            # 3. Delete from Structured Data
            self.structured_collection.delete_many({"file_id": canonical_id})

            # 4. Delete from Elasticsearch
            search_service.delete_document(str(canonical_id))

            # 5. Delete from Neo4j
            try:
                from app.services.graph_service import graph_service
                graph_service.delete_document(canonical_id)
            except Exception as e:
                logger.warning("Error deleting from Neo4j: %s", e)

            # 6. Delete from Qdrant
            try:
                from app.services.vector_service import vector_service
                vector_service.delete_document(canonical_id)
            except Exception as e:
                logger.warning("Error deleting from Qdrant: %s", e)

            return True
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Error deleting document: %s", e)
            raise e

    def delete_all_documents(self, owner: str = None):
        """Deletes every document visible to `owner` (their own uploads + legacy,
        ownerless ones) across all services. Without an owner, wipes everything
        (kept for internal/admin use, but the API always passes the current user)."""
        try:
            ofilter = owner_filter(owner)
            docs = list(self.collection.find(ofilter))

            for doc in docs:
                file_id = doc.get("file_id") or doc.get("gridfs_id")

                try:
                    self.fs.delete(ObjectId(file_id))
                except Exception as e:
                    logger.warning("Error deleting GridFS file %s: %s", file_id, e)

                if file_id:
                    try:
                        search_service.delete_document(str(file_id))
                    except Exception as e:
                        logger.warning("Error clearing Elasticsearch for %s: %s", file_id, e)

                    try:
                        from app.services.graph_service import graph_service
                        graph_service.delete_document(file_id)
                    except Exception as e:
                        logger.warning("Error clearing Neo4j for %s: %s", file_id, e)

                    try:
                        from app.services.vector_service import vector_service
                        vector_service.delete_document(file_id)
                    except Exception as e:
                        logger.warning("Error clearing Qdrant for %s: %s", file_id, e)

            self.collection.delete_many(ofilter)
            self.structured_collection.delete_many(ofilter)

            return True
        except Exception as e:
            logger.error("Error wiping documents: %s", e)
            raise e

    def search_mongo(self, query, owner: str = None):
        """Perform a regex search on MongoDB metadata."""
        try:
            # Case-insensitive regex search on filename or text_content
            regex_query = {"$regex": query, "$options": "i"}
            mongo_query = {
                "$or": [
                    {"filename": regex_query},
                    {"text_content": regex_query}
                ]
            }
            ofilter = owner_filter(owner)
            if ofilter:
                mongo_query = {"$and": [mongo_query, ofilter]}
            cursor = self.collection.find(mongo_query).limit(10)

            hits = []
            for doc in cursor:
                hits.append({
                    "_score": 1.0, 
                    "_source": {
                        "filename": doc.get("filename"),
                        "metadata": {
                            "page_count": doc.get("page_count"),
                            "hash": doc.get("hash"),
                            "type": "MongoDB Regex"
                        }
                    },
                    "highlight": {}
                })
            
            return {
                "hits": {
                    "total": {"value": len(hits)},
                    "hits": hits
                }
            }
        except Exception as e:
            logger.warning("MongoDB search error: %s", e)
            return {"hits": {"total": {"value": 0}, "hits": []}}

    async def search_hybrid(self, query, top_n=10, use_rerank=True, use_graph_rag=False, use_crag=False, owner=None):
        """
        Orchestrates an advanced search in parallel for maximum speed.
        """
        import asyncio
        from app.services.graph_service import graph_service
        from app.services.vector_service import vector_service
        from app.services.rerank_service import rerank_service
        from app.core.metrics import STAGE_LATENCY
        import time

        # 1. Retrieval in Parallel
        # search_service/vector_service/graph_service are sync clients, so each
        # call is offloaded to a thread — without this, awaiting these
        # coroutines never actually yields control (no real await inside),
        # and asyncio.gather below would run them one after another instead
        # of concurrently.
        async def fetch_elastic():
            start = time.perf_counter()
            try: return (await asyncio.to_thread(search_service.search, query, owner=owner)).get("hits", {}).get("hits", [])
            except: return []
            finally: STAGE_LATENCY.labels(stage="es_search").observe(time.perf_counter() - start)

        async def fetch_vector():
            start = time.perf_counter()
            try: return (await asyncio.to_thread(vector_service.search, query, owner=owner)).get("hits", {}).get("hits", [])
            except: return []
            finally: STAGE_LATENCY.labels(stage="qdrant_search").observe(time.perf_counter() - start)

        async def fetch_graph():
            start = time.perf_counter()
            try: return (await asyncio.to_thread(graph_service.search, query, owner=owner)).get("hits", {}).get("hits", [])
            except: return []
            finally: STAGE_LATENCY.labels(stage="neo4j_query").observe(time.perf_counter() - start)

        # Run all retrievers simultaneously
        elastic_hits, vector_hits, graph_hits = await asyncio.gather(
            fetch_elastic(),
            fetch_vector(),
            fetch_graph()
        )

        # 2. CRAG Step (Corrective Retrieval)
        if use_crag:
            top_score = elastic_hits[0]["_score"] if elastic_hits else 0
            if top_score < 0.5:
                # Basic search as fallback
                mongo_hits = self.search_mongo(query, owner=owner)["hits"]["hits"]
                elastic_hits.extend(mongo_hits)

        # 3. Fusion (RRF)
        fused_results = self._apply_rrf([
            ("Elastic", elastic_hits), 
            ("Qdrant", vector_hits), 
            ("Neo4j", graph_hits)
        ])
        
        # 4. Reranking (Only if useful and not too many docs)
        if use_rerank and fused_results:
            # Optimize: Rerank only top 15 instead of 30 to save time
            rerank_candidates = fused_results[:15]
            rerank_start = time.perf_counter()
            reranked_results = await asyncio.to_thread(rerank_service.rerank, query, rerank_candidates, top_n=top_n)
            STAGE_LATENCY.labels(stage="reranking").observe(time.perf_counter() - rerank_start)


            final_results = []
            for hit in reranked_results:
                r_score = hit.get("rerank_score", -10)
                if r_score > -5.0: # Slightly more lenient threshold
                    hit["_score"] = r_score
                    final_results.append(hit)
            
            # If reranking filtered everything, fallback to fused
            if not final_results:
                final_results = fused_results[:top_n]
        else:
            final_results = fused_results[:top_n]

        return {
            "hits": {
                "total": {"value": len(final_results)},
                "hits": final_results[:top_n]
            }
        }

    def _apply_rrf(self, engine_tuple_list, k=60):
        """
        Combines multiple ranked lists using Reciprocal Rank Fusion.
        engine_tuple_list: list of (engine_name, hit_list)
        """
        rrf_scores = {}
        doc_map = {}

        for engine_name, hit_list in engine_tuple_list:
            for rank, hit in enumerate(hit_list):
                doc_id = hit.get("_source", {}).get("filename")
                if not doc_id: continue

                if doc_id not in rrf_scores:
                    rrf_scores[doc_id] = 0.0
                    doc_map[doc_id] = hit
                    # Initialize engines list
                    if "engines" not in doc_map[doc_id]["_source"]["metadata"]:
                        doc_map[doc_id]["_source"]["metadata"]["engines"] = []

                rrf_scores[doc_id] += 1.0 / (rank + k)
                
                # Track original engines
                if engine_name not in doc_map[doc_id]["_source"]["metadata"]["engines"]:
                    doc_map[doc_id]["_source"]["metadata"]["engines"].append(engine_name)

        sorted_keys = sorted(rrf_scores.keys(), key=lambda x: rrf_scores[x], reverse=True)
        
        fused = []
        for key in sorted_keys:
            doc = doc_map[key]
            doc["rrf_score"] = rrf_scores[key]
            fused.append(doc)
            
        return fused

pdf_service = PDFService()
