#requires -version 5.1
<#
Backs up the named Docker volumes behind MongoDB, Neo4j, Qdrant and
Elasticsearch into ./backups/<timestamp>/*.tar.gz - no DB-specific tooling
required on the host, just Docker.

Volumes are tar'd while the containers keep running (no downtime), so a
backup can in theory catch a write mid-flight. That's an acceptable
trade-off for a local dev/small-deployment backup; for a stricter
guarantee, stop the stack first (`docker compose stop`) before running this.

Usage:
    .\scripts\backup.ps1
    .\scripts\backup.ps1 -OutDir D:\backups-externos
#>
param(
    [string]$OutDir = "$PSScriptRoot\..\backups"
)

$ErrorActionPreference = "Stop"

$timestamp = Get-Date -Format "yyyy-MM-dd_HHmmss"
$dest = Join-Path $OutDir $timestamp
New-Item -ItemType Directory -Force -Path $dest | Out-Null

$volumes = @("mongodb_data", "neo4j_data", "qdrant_data", "elasticsearch_data")
$project = (Get-Item "$PSScriptRoot\..").Name.ToLower() -replace '[^a-z0-9]', ''

foreach ($vol in $volumes) {
    $volName = "$project`_$vol"
    $exists = docker volume ls -q --filter "name=$volName" 2>$null
    if (-not $exists) {
        Write-Warning "Volume $volName não encontrado, pulando."
        continue
    }

    Write-Host "Backup de $volName..."
    docker run --rm `
        -v "${volName}:/volume" `
        -v "${dest}:/backup" `
        alpine sh -c "tar czf /backup/$vol.tar.gz -C /volume ."
}

Write-Host "`nBackup concluído em: $dest"
Write-Host "Para restaurar um volume: pare o container, recrie o volume vazio, e rode:"
Write-Host "  docker run --rm -v <volume>:/volume -v ${dest}:/backup alpine sh -c `"cd /volume && tar xzf /backup/<nome>.tar.gz`""
