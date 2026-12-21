param([Parameter(Mandatory)][switch]$RunLinked)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$expected = 'kvkucyelmhucimsklnrl'
$actual = (Get-Content (Join-Path $root 'supabase/.temp/project-ref') -Raw).Trim()
if ($actual -ne $expected) {
    throw 'The linked project differs from the Civic Connect test target.'
}

$suites = @(
    'schema_smoke.sql'
    'auth_profiles_smoke.sql'
    'storage_smoke.sql'
    'geospatial_smoke.sql'
    'security_smoke.sql'
    'complaint_management_smoke.sql'
    'evidence_management_smoke.sql'
    'geospatial_service_smoke.sql'
    'department_routing_smoke.sql'
    'citizen_services_smoke.sql'
    'ai_receipts_smoke.sql'
)

Push-Location $root
try {
    foreach ($suite in $suites) {
        Write-Host "Running $suite"
        & npx.cmd --no-install supabase db query --remote --yes --file "supabase/tests/$suite"
        if ($LASTEXITCODE -ne 0) {
            throw "$suite failed with exit code $LASTEXITCODE."
        }
        Write-Host "PASS - ROLLBACK-ONLY SQL - $suite"
    }
} finally {
    Pop-Location
}
