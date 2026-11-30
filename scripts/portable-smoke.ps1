param([string]$Workspace = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Stop'
$workspacePath = [IO.Path]::GetFullPath($Workspace)
$smokeRoot = [IO.Path]::GetFullPath((Join-Path $workspacePath ('.test-data\portable-smoke-' + [Guid]::NewGuid().ToString('N'))))
if (-not $smokeRoot.StartsWith($workspacePath.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Smoke directory must be inside the workspace.' }
$version = (Get-Content -LiteralPath (Join-Path $workspacePath 'package.json') -Raw | ConvertFrom-Json).version
$portable = Get-ChildItem -LiteralPath (Join-Path $workspacePath 'release') -Filter "Genie-$version-*-Portable.exe" | Select-Object -First 1
if (-not $portable) { throw 'Build the portable app first.' }
New-Item -ItemType Directory -Path $smokeRoot | Out-Null
$executable = Join-Path $smokeRoot 'Genie-Portable.exe'
Copy-Item -LiteralPath $portable.FullName -Destination $executable
$sample = Join-Path $smokeRoot 'portable sample.md'
Set-Content -LiteralPath $sample -Value '# Portable magic' -Encoding utf8
$run = Start-Process -FilePath $executable -ArgumentList @('convert', ('"' + $sample + '"'), 'pdf') -PassThru -Wait -WindowStyle Hidden
if ($run.ExitCode -ne 0) { throw "Portable conversion failed: $($run.ExitCode)" }
$output = Join-Path $smokeRoot 'Converted\portable sample_converted.pdf'
if (-not (Test-Path -LiteralPath $output)) { throw 'Portable app did not create a PDF.' }
if (-not (Test-Path -LiteralPath (Join-Path $smokeRoot 'GenieData\settings.json'))) { throw 'Portable preferences were not stored next to the executable.' }
Write-Output 'Portable smoke passed. Converted PDF and portable preferences are present.'
