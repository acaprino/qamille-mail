# Gives this computer's own address the names of Google's servers and a certificate Windows trusts for them, so that
# the real Qamille.exe talks to the test's Google (tests/live.mjs). It changes the hosts file and the trusted
# certificates of the whole computer: only on a CI machine, which is thrown away afterwards.
param([Parameter(Mandatory)][string]$Folder, [Parameter(Mandatory)][string]$Password, [Parameter(Mandatory)][string]$Names)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'The live tests redirect Google for the whole computer: they run only in GitHub Actions.' }
$hosts = $Names -split ','
$certificate = New-SelfSignedCertificate -DnsName $hosts -CertStoreLocation Cert:\LocalMachine\My -NotAfter (Get-Date).AddDays(2) -FriendlyName 'Qamille live tests'
$secret = ConvertTo-SecureString $Password -AsPlainText -Force
Export-PfxCertificate -Cert $certificate -FilePath (Join-Path $Folder 'google.pfx') -Password $secret -CryptoAlgorithmOption AES256_SHA256 | Out-Null
$root = [Security.Cryptography.X509Certificates.X509Store]::new('Root', 'LocalMachine')
$root.Open('ReadWrite')
$root.Add([Security.Cryptography.X509Certificates.X509Certificate2]::new($certificate.RawData))
$root.Close()
Add-Content -Path "$env:SystemRoot\System32\drivers\etc\hosts" -Value (@('') + ($hosts | ForEach-Object { "127.0.0.1 $_" }))
Clear-DnsClientCache
foreach ($name in $hosts) {
  $address = [Net.Dns]::GetHostAddresses($name) | ForEach-Object IPAddressToString
  if ("$address" -ne '127.0.0.1') { throw "$name is $address, not this computer: the tests would reach the real Google." }
}
Write-Host "Google is on this computer: $Names"
