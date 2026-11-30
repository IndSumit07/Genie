param([string]$Workspace = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Stop'
$workspacePath = [IO.Path]::GetFullPath($Workspace)
if (Test-Path -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\3d825b95-c1ef-5aa6-a730-87903f78aa27') { throw 'An existing Genie installation was found. Run this smoke test on a clean Windows VM instead.' }
if (Test-Path -LiteralPath 'HKCU:\Software\Classes\*\shell\Genie') { throw 'Existing Genie shell integration was found. Use a clean Windows VM for this test.' }
$smokeRoot = [IO.Path]::GetFullPath((Join-Path $workspacePath ('.test-data\installer-smoke-' + [Guid]::NewGuid().ToString('N'))))
if (-not $smokeRoot.StartsWith($workspacePath.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Smoke directory must be inside the workspace.' }
if (Test-Path -LiteralPath $smokeRoot) { throw 'Use a fresh smoke directory. The script does not remove an existing installation.' }
$version = (Get-Content -LiteralPath (Join-Path $workspacePath 'package.json') -Raw | ConvertFrom-Json).version
$installer = Get-ChildItem -LiteralPath (Join-Path $workspacePath 'release') -Filter "Genie-$version-*-Setup.exe" | Select-Object -First 1
if (-not $installer) { throw 'Build the installer before running the smoke test.' }
New-Item -ItemType Directory -Path $smokeRoot | Out-Null
$installDir = Join-Path $smokeRoot 'app'
$profileDir = Join-Path $smokeRoot 'profile'
$sample = Join-Path $smokeRoot 'sample.md'
Set-Content -LiteralPath $sample -Value '# Installer smoke test' -Encoding utf8
$installProcess = Start-Process -FilePath $installer.FullName -ArgumentList @('/S', "/D=$installDir") -PassThru -Wait -WindowStyle Hidden
if ($installProcess.ExitCode -ne 0) { throw "Installer failed: $($installProcess.ExitCode)" }
$executable = Join-Path $installDir 'Genie.exe'
if (-not (Test-Path -LiteralPath $executable)) { throw 'Installed executable is missing.' }
$env:GENIE_USER_DATA = $profileDir
$stdoutPath = Join-Path $smokeRoot 'cli-output.json'
$stderrPath = Join-Path $smokeRoot 'cli-error.txt'
try {
  $conversion = Start-Process -FilePath $executable -ArgumentList @('convert', ('"' + $sample + '"'), 'pdf') -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru -Wait -WindowStyle Hidden
  if ($conversion.ExitCode -ne 0) { throw "Installed conversion failed: $(Get-Content -LiteralPath $stderrPath -Raw)" }
  $output = Join-Path $smokeRoot 'Converted\sample_converted.pdf'
  if (-not (Test-Path -LiteralPath $output)) { throw 'Installed app did not produce the expected PDF.' }
} finally {
  Remove-Item Env:GENIE_USER_DATA -ErrorAction SilentlyContinue
  $uninstaller = Get-ChildItem -LiteralPath $installDir -Filter '*Uninstall*.exe' | Select-Object -First 1
  if ($uninstaller) {
    $uninstallProcess = Start-Process -FilePath $uninstaller.FullName -ArgumentList @('/S') -PassThru -Wait -WindowStyle Hidden
    if ($uninstallProcess.ExitCode -ne 0) { throw "Uninstaller failed: $($uninstallProcess.ExitCode)" }
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    while ((Test-Path -LiteralPath $executable) -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 250 }
    if (Test-Path -LiteralPath $executable) { throw 'Uninstall left the program executable behind.' }
  }
}
if (-not (Test-Path -LiteralPath (Join-Path $smokeRoot 'Converted\sample_converted.pdf'))) { throw 'Uninstall removed a converted file.' }
Write-Output 'Installer smoke test passed. Application removed; converted output retained.'
