$ErrorActionPreference = "Stop"

if (-not (Get-Command openssl -ErrorAction SilentlyContinue)) {
  throw "OpenSSL is required. Install it with Git for Windows or a Windows package manager."
}

$root = Split-Path -Parent $PSScriptRoot
$certs = Join-Path $root "certs"
New-Item -ItemType Directory -Force $certs | Out-Null

function New-Certificate($name, $subject, $extendedKeyUsage) {
  & openssl genrsa -out (Join-Path $certs "$name.key") 3072
  & openssl req -new -key (Join-Path $certs "$name.key") -out (Join-Path $certs "$name.csr") -subj $subject
  $ext = Join-Path $certs "$name.ext"
  @"
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=$extendedKeyUsage
subjectAltName=DNS:mosquitto,DNS:localhost
"@ | Set-Content -Path $ext -NoNewline
  & openssl x509 -req -in (Join-Path $certs "$name.csr") -CA (Join-Path $certs "ca.crt") -CAkey (Join-Path $certs "ca.key") -CAcreateserial -out (Join-Path $certs "$name.crt") -days 825 -sha256 -extfile $ext
  Remove-Item (Join-Path $certs "$name.csr"), $ext -Force
}

& openssl genrsa -out (Join-Path $certs "ca.key") 4096
& openssl req -x509 -new -nodes -key (Join-Path $certs "ca.key") -sha256 -days 1825 -out (Join-Path $certs "ca.crt") -subj "/CN=SmartFlow Development CA"
New-Certificate "server" "/CN=mosquitto" "serverAuth"
New-Certificate "sensor-intersection-01" "/CN=sensor-intersection-01" "clientAuth"
New-Certificate "telemetry-validator" "/CN=telemetry-validator" "clientAuth"
& openssl rand -hex 32 | Set-Content -Path (Join-Path $certs "iot_hmac.secret") -NoNewline
Remove-Item (Join-Path $certs "ca.srl") -Force -ErrorAction SilentlyContinue
Write-Output "Development certificates and HMAC secret generated under $certs"
