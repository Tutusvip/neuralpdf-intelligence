from fastapi import APIRouter, Depends
from app.core.security import get_current_user
from app.services.search_service import search_service
from app.services.llm_service import llm_service
from app.services.sql_service import sql_service

router = APIRouter()

@router.get("/extracted")
async def get_extracted_data(current_user: str = Depends(get_current_user)):
    # Helper to get all data
    df = sql_service._get_dataframe(owner=current_user)
    if df.empty:
        return []
    return df.to_dict(orient="records")

@router.get("/search")
async def search_documents(q: str, mode: str = "elastic", current_user: str = Depends(get_current_user)):
    if mode == "neo4j":
        from app.services.graph_service import graph_service
        results = graph_service.search(q, owner=current_user)
    elif mode == "qdrant":
        from app.services.vector_service import vector_service
        results = vector_service.search(q, owner=current_user)
    elif mode == "mongo":
        from app.services.pdf_service import pdf_service
        results = pdf_service.search_mongo(q, owner=current_user)
    elif mode == "hybrid":
        from app.services.pdf_service import pdf_service
        results = await pdf_service.search_hybrid(q, owner=current_user)
    elif mode == "graph_rag":
        from app.services.pdf_service import pdf_service
        results = await pdf_service.search_hybrid(q, use_graph_rag=True, owner=current_user)
    elif mode == "crag":
        from app.services.pdf_service import pdf_service
        results = await pdf_service.search_hybrid(q, use_crag=True, owner=current_user)
    elif mode == "all":
        from app.services.pdf_service import pdf_service
        # All features: Hybrid + Rerank + GraphRAG + CRAG
        results = await pdf_service.search_hybrid(q, use_rerank=True, use_graph_rag=True, use_crag=True, owner=current_user)
    else:
        results = search_service.search(q, owner=current_user)

    # Deduplicate results by filename as a final safety check
    unique_hits = []
    seen_filenames = set()
    for hit in results['hits']['hits']:
        fname = hit['_source']['filename']
        if fname not in seen_filenames:
            unique_hits.append(hit)
            seen_filenames.add(fname)

    return {
        "count": len(unique_hits),
        "hits": [
            {
                "score": hit['_score'],
                "filename": hit['_source']['filename'],
                "metadata": hit['_source']['metadata'],
                "highlight": hit.get('highlight', {})
            }
            for hit in unique_hits
        ]
    }
