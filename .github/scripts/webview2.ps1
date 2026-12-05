# The packaged app needs the WebView2 Evergreen runtime: the runner's, or the one Microsoft's signed bootstrapper installs.
# Run by the release (.github/release.json, build) before the packaged app is opened.
$ErrorActionPreference = 'Stop'
$session = (Get-Process -Id $PID).SessionId
Write-Host "Image $env:ImageOS $env:ImageVersion; session $session; interactive: $([Environment]::UserInteractive)"
function Get-WebView2Version {
  $client = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
  foreach ($key in "HKLM:\SOFTWARE\WOW6432Node\$client", "HKCU:\Software\$client") {
    $value = Get-ItemPropertyValue -LiteralPath $key -Name pv -ErrorAction SilentlyContinue
    [version]$version = $null
    if ([version]::TryParse([string]$value, [ref]$version) -and $version -gt [version]'0.0.0.0') { return $version }
  }
}
$runtime = Get-WebView2Version
if (-not $runtime) {
  $installer = Join-Path $env:RUNNER_TEMP 'MicrosoftEdgeWebview2Setup.exe'
  Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $installer
  $signature = Get-AuthenticodeSignature -LiteralPath $installer
  if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation(?:,|$)') {
    throw 'The Evergreen bootstrapper does not have a valid Microsoft signature.'
  }
  $setup = Start-Process -FilePath $installer -ArgumentList '/silent','/install' -Wait -PassThru -WindowStyle Hidden
  $runtime = Get-WebView2Version
  if (-not $runtime) { throw "WebView2 Evergreen is unavailable after setup (exit $($setup.ExitCode))." }
}
Write-Host "Installed WebView2 Evergreen version: $runtime"
