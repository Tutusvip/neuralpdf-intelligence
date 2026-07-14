param(
    [switch]$WipeData  # only pass this if the safe recreate below doesn't fix it
)

Write-Host "Recreating the neo4j container (data volume kept)..."
docker compose rm -f neo4j
docker compose up -d neo4j

Write-Host "Waiting for Neo4j to become healthy..."
Start-Sleep -Seconds 15
docker logs neo4j --tail 20

if ($WipeData) {
    Write-Host "`n--WipeData was passed: wiping the neo4j_data volume too--"
    docker compose stop backend neo4j
    docker compose rm -f neo4j
    docker volume rm projeto2_neo4j_data
    docker compose up -d neo4j
    Start-Sleep -Seconds 15
    docker compose up -d backend
}

Write-Host "`nDone! Check logs with: docker logs neo4j"
