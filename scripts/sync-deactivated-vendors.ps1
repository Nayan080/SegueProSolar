param(
  [Parameter(Mandatory)][string]$CsvPath,
  [Parameter(Mandatory)][string]$SourceUrl
)
$ErrorActionPreference = 'Stop'
$rows = @(Import-Csv -LiteralPath $CsvPath | ForEach-Object { @{ name = $_.name; sourceUrl = $SourceUrl } })
$inputFile = New-TemporaryFile
Push-Location (Join-Path $PSScriptRoot '..')
try {
  ConvertTo-Json -InputObject $rows -Depth 3 | Set-Content -LiteralPath $inputFile.FullName -Encoding utf8
  pnpm --filter '@segueprosolar/api' exec tsx --env-file-if-exists=../../.env src/db/import-deactivated.ts $inputFile.FullName
  if ($LASTEXITCODE -ne 0) { throw "Vendor import failed." }
} finally {
  Pop-Location
  Remove-Item -LiteralPath $inputFile.FullName
}
