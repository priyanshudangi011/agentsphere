param([switch]$Provision)

$agentRepo = Split-Path -Parent $PSScriptRoot
$agentConfig = Join-Path $agentRepo '.env.evaluator'
function New-AgentEvaluatorSecret {
  [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
}

if ($Provision -and !(Test-Path -LiteralPath $agentConfig)) {
  $dbSecret = New-AgentEvaluatorSecret
  $roleSecret = New-AgentEvaluatorSecret
  $accessSecret = New-AgentEvaluatorSecret
  $refreshSecret = New-AgentEvaluatorSecret
  $existing = docker exec agentsphere-postgres psql -U agentsphere -d postgres -Atc "SELECT datname FROM pg_database WHERE datname = 'agentsphere_evaluator'"
  if ($LASTEXITCODE -ne 0 -or $existing) { throw 'Cannot provision a fresh dedicated evaluator database.' }
  "CREATE ROLE agentsphere_evaluator LOGIN PASSWORD '${dbSecret}'" | docker exec -i agentsphere-postgres psql -v ON_ERROR_STOP=1 -U agentsphere -d postgres -q
  if ($LASTEXITCODE -ne 0) { throw 'Unable to create the independent evaluator database role.' }
  docker exec agentsphere-postgres createdb -U agentsphere -O agentsphere_evaluator agentsphere_evaluator
  if ($LASTEXITCODE -ne 0) { throw 'Unable to create the evaluator database.' }
  docker exec agentsphere-postgres psql -v ON_ERROR_STOP=1 -U agentsphere -d agentsphere_evaluator -qc 'CREATE EXTENSION IF NOT EXISTS vector'
  if ($LASTEXITCODE -ne 0) { throw 'Unable to enable pgvector in the evaluator database.' }
  @{
    DATABASE_URL = "postgresql://agentsphere_evaluator:${dbSecret}@127.0.0.1:5439/agentsphere_evaluator?schema=public"
    AGENTSPHERE_EVALUATOR_PASSWORD = $roleSecret
    JWT_ACCESS_SECRET = $accessSecret
    JWT_REFRESH_SECRET = $refreshSecret
  } | ConvertTo-Json -Compress | Set-Content -LiteralPath $agentConfig
}

if (!(Test-Path -LiteralPath $agentConfig)) { throw 'Provision the isolated evaluator database first.' }
$agentSettings = Get-Content -LiteralPath $agentConfig -Raw | ConvertFrom-Json
if (([Uri]$agentSettings.DATABASE_URL).AbsolutePath -ne '/agentsphere_evaluator') { throw 'Evaluator database boundary check failed.' }
foreach ($entry in $agentSettings.PSObject.Properties) {
  [Environment]::SetEnvironmentVariable($entry.Name, [string]$entry.Value, 'Process')
}
$env:AGENTSPHERE_EVALUATOR_MODE = '1'
$env:AGENTSPHERE_DEMO_INTERACTIVE = '1'
$env:AGENTSPHERE_DEMO_API_PORT = '4228'
$env:API_HOST = '127.0.0.1'
$env:PORT = '4228'
$env:MODEL_GATEWAY_URL = 'http://127.0.0.1:8228'
$env:PLAYGROUND_MODEL_PROVIDER = 'mock'

if ($Provision) {
  Push-Location $agentRepo
  try {
    npm run db:migrate
    if ($LASTEXITCODE -ne 0) { throw 'Evaluator migrations failed.' }
    npm run db:seed
    if ($LASTEXITCODE -ne 0) { throw 'Evaluator seed failed.' }
  } finally { Pop-Location }
}
