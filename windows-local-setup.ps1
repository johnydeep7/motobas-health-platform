[CmdletBinding()]
param(
  [switch]$StartApps
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

function Require-Command([string]$Name, [string]$Hint) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Missing command: $Name. $Hint"
  }
}
function Run-Step([string]$Title, [scriptblock]$Action) {
  Write-Host "`n=== $Title ===" -ForegroundColor Cyan
  & $Action
  if ($LASTEXITCODE -ne 0) { throw "Step failed: $Title (exit $LASTEXITCODE)" }
}

Write-Host "Motobas Health Platform v0.6.0 - local setup" -ForegroundColor Green
Require-Command "node" "Install Node.js 20.11+ LTS, then reopen PowerShell."
Require-Command "npm" "Install Node.js 20.11+ LTS; npm is included."
Require-Command "docker" "Install Docker Desktop, start it, and enable Linux containers."

$nodeVersion = (node -p "process.versions.node").Trim()
$major = [int]($nodeVersion.Split('.')[0])
$minor = [int]($nodeVersion.Split('.')[1])
if (($major -lt 20) -or (($major -eq 20) -and ($minor -lt 11))) {
  throw "Node.js 20.11+ required. Detected $nodeVersion"
}
$dockerInfo = docker info 2>&1
if ($LASTEXITCODE -ne 0) { throw "Docker Desktop is installed but its engine is not running. Start Docker Desktop and retry." }

if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "Created root .env from .env.example"
}
if (-not (Test-Path "apps/web/.env.local")) {
  Copy-Item "apps/web/.env.example" "apps/web/.env.local"
  Write-Host "Created apps/web/.env.local"
}

Run-Step "Start PostgreSQL and Redis" {
  docker compose -f infra/docker-compose.yml up -d
}

Run-Step "Install Node dependencies" {
  npm install
}

Run-Step "Validate Prisma schema" {
  npm run db:validate
}

Run-Step "Generate Prisma Client" {
  npm run db:generate
}

$migrationsPath = Join-Path $Root "prisma/migrations"
$hasMigration = (Test-Path $migrationsPath) -and
  (@(Get-ChildItem $migrationsPath -Recurse -Filter migration.sql -ErrorAction SilentlyContinue).Count -gt 0)

if (-not $hasMigration) {
  Write-Host "`nNo Prisma migration found. Creating the initial local database migration..." -ForegroundColor Yellow
  Run-Step "Create and apply initial Prisma migration" {
    npm run prisma:migrate --workspace @motobas/api -- --name init
  }
} else {
  Write-Host "`nExisting Prisma migrations detected; applying them..." -ForegroundColor Yellow
  Run-Step "Apply existing migrations" {
    npx prisma migrate deploy --schema prisma/schema.prisma
  }
}

Write-Host @"

BASE SETUP COMPLETE.

One-time database integrity SQL is NOT applied automatically.
After confirming that the initial Prisma migration succeeded, run this ONCE
from the repository root in PowerShell:

  cmd /c "docker compose -f infra/docker-compose.yml exec -T postgres psql -U motobas -d motobas < prisma\booking-integrity.sql"

Do not run that SQL a second time. It adds PostgreSQL constraints and is not
a repeatable migration. If it reports an error, stop and inspect the database;
do not rerun it blindly.

Then start the apps in two separate PowerShell windows:
  npm run dev:api
  npm run dev:web

Web: http://localhost:3000
API health: http://localhost:4000/api/v1/health

The database starts empty. No clinics, doctors, villages, services, or schedules
are automatically seeded. Do not open public booking until real test data and
the integration/security checks have been completed.
"@ -ForegroundColor Green

if ($StartApps) {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root'; npm run dev:api"
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root'; npm run dev:web"
  Write-Host "Started API and Web in separate PowerShell windows."
}
