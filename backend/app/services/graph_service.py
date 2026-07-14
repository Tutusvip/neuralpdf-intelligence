import logging
from neo4j import GraphDatabase
from app.core.config import settings

logger = logging.getLogger(__name__)


class GraphService:
    def __init__(self):
        self.driver = None
        # Connection will be attempted on first use or via background task
        # to prevent blocking application startup

    def _get_driver(self):
        if self.driver:
            return self.driver
        
        try:
            from neo4j import GraphDatabase
            self.driver = GraphDatabase.driver(
                settings.NEO4J_URI,
                auth=(settings.NEO4J_USER, settings.NEO4J_PASSWORD)
            )
            # Create FullText Index if not exists
            try:
                with self.driver.session() as session:
                    session.run(
                        "CREATE FULLTEXT INDEX pdf_index IF NOT EXISTS FOR (d:Document) ON EACH [d.filename, d.content]"
                    )
                    session.run(
                        "CREATE INDEX file_id_index IF NOT EXISTS FOR (d:Document) ON (d.file_id)"
                    )
            except Exception as e:
                logger.error("Neo4j Index Init Error: %s", e)

            return self.driver
        except Exception:
            return None

    def search(self, query, owner=None):
        driver = self._get_driver()
        if not driver:
            return {"hits": {"total": {"value": 0}, "hits": []}}

        try:
            with driver.session() as session:
                # Use Lucene FullText Query (Fuzzy matching with ~)
                # Lucene FullText in Neo4j often dislikes leading wildcards unless configured.
                # We'll use a broad match + fuzzy match.
                clean_query = query.replace('"', '').replace("'", "").replace(':', '')
                lucene_query = f"{clean_query}* OR {clean_query}~"

                owner_clause = "WHERE (node.owner = $owner OR node.owner IS NULL OR node.owner = '') " if owner else ""
                result = session.run(
                    "CALL db.index.fulltext.queryNodes('pdf_index', $q) YIELD node, score "
                    f"{owner_clause}"
                    "RETURN node, score LIMIT 10",
                    {"q": lucene_query, "owner": owner}
                )
                
                hits = []
                for record in result:
                    node = record["node"]
                    hits.append({
                        "_score": record["score"],
                        "_source": {
                            "filename": node["filename"],
                            "metadata": {
                                "page_count": node.get("page_count"),
                                "hash": node.get("hash"),
                                "cover_id": node.get("cover_id"),
                                "type": "Graph Node (Lucene)"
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
            logger.error("Neo4j search error: %s", e)
            return {"hits": {"total": {"value": 0}, "hits": []}}

    def close(self):
        if self.driver:
            self.driver.close()

    def index_document(self, file_id, filename, metadata):
        driver = self._get_driver()
        if not driver:
            return

        try:
            with driver.session() as session:
                session.run(
                    """
                    MERGE (d:Document {file_id: $file_id})
                    SET d.filename = $filename,
                        d.page_count = $page_count,
                        d.hash = $hash,
                        d.content = $content,
                        d.cover_id = $cover_id,
                        d.owner = $owner
                    """,
                    file_id=file_id,
                    filename=filename,
                    page_count=metadata.get("page_count", 0),
                    hash=metadata.get("hash", ""),
                    content=metadata.get("text_content", ""),
                    cover_id=metadata.get("cover_id"),
                    owner=metadata.get("owner") or ""
                )
        except Exception as e:
            logger.error("Neo4j indexing error: %s", e)

    def delete_document(self, file_id):
        driver = self._get_driver()
        if not driver:
            return

        try:
            with driver.session() as session:
                session.run(
                    """
                    MATCH (d:Document {file_id: $file_id})
                    DETACH DELETE d
                    """,
                    file_id=file_id
                )
        except Exception as e:
            logger.error("Neo4j deletion error: %s", e)



graph_service = GraphService()
