param([string]$Thumbprint = $env:GENIE_SIGNING_THUMBPRINT)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $project
$version = (Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json).version
$files = @("Genie-$version-x64-Setup.exe", "Genie-$version-x64-Portable.exe")

# The key stays in the provider's Windows certificate store or hardware token.
$Thumbprint = ($Thumbprint -replace '\s', '').ToUpperInvariant()
if ($Thumbprint -notmatch '^[0-9A-F]{40}$') {
    throw 'Set GENIE_SIGNING_THUMBPRINT to the thumbprint of your publicly trusted code-signing certificate.'
}
$certificate = Get-ChildItem Cert:\CurrentUser\My, Cert:\LocalMachine\My -CodeSigningCert |
    Where-Object { $_.Thumbprint -eq $Thumbprint -and $_.HasPrivateKey } |
    Select-Object -First 1
if (!$certificate -or !$certificate.Verify()) {
    throw 'Windows could not verify the selected code-signing certificate or locate its private key.'
}
foreach ($file in $files) {
    if (Test-Path -LiteralPath (Join-Path release $file)) {
        throw "Release $version already exists. Use a new version before building a replacement download."
    }
}

function Run-Step([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE." }
}
Run-Step npm.cmd @('run', 'build')
Run-Step npm.cmd @('run', 'prepare:resources')
Run-Step node @('scripts/package.mjs', '--publish', 'never', '-c.forceCodeSigning=true',
    "-c.win.signtoolOptions.certificateSha1=$Thumbprint",
    '-c.win.signtoolOptions.rfc3161TimeStampServer=http://timestamp.digicert.com')

foreach ($file in @('win-unpacked\Genie.exe') + $files) {
    $signature = Get-AuthenticodeSignature -LiteralPath (Join-Path release $file)
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $Thumbprint -or !$signature.TimeStamperCertificate) {
        throw "Signature verification failed for $file. Check the publisher and timestamp before distributing."
    }
}
Run-Step node @('scripts/release-manifest.mjs')
Write-Output "Verified timestamped release $version signed by $($certificate.Subject)."
