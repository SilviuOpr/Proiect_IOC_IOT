$ErrorActionPreference = "Stop"

$docker = "C:\Program Files\Docker\Docker\resources\bin\docker.exe"
if (-not (Test-Path $docker)) {
  throw "Docker Desktop is required."
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
  $compose = { & $docker compose @args }
  $status = & $docker compose ps --status running --services
  if ($status -notcontains "mosquitto") {
    throw "Mosquitto is not running. Start it with: docker compose up --build -d"
  }

  function Assert-Rejected([string]$name, [scriptblock]$command) {
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      & $command *> $null
      $exitCode = $LASTEXITCODE
    }
    finally {
      $ErrorActionPreference = $previousPreference
    }
    if ($exitCode -eq 0) {
      throw "$name was accepted unexpectedly."
    }
    Write-Output "PASS: $name"
  }

  Assert-Rejected "anonymous MQTT connection" {
    & $docker compose exec -T mosquitto mosquitto_sub -h localhost -p 8883 `
      -t '$SYS/broker/uptime' -C 1 -W 2
  }

  Assert-Rejected "unauthorized sensor topic subscription" {
    & $docker compose exec -T mosquitto mosquitto_sub -h localhost -p 8883 `
      --cafile /mosquitto/certs/ca.crt `
      --cert /mosquitto/certs/sensor-intersection-01.crt `
      --key /mosquitto/certs/sensor-intersection-01.key `
      -t smartflow/validated/forbidden -C 1 -W 2
  }

  $hmacResult = & $docker compose exec -T iot-simulator node /app/hmac-test.js
  if ($LASTEXITCODE -ne 0) {
    throw "HMAC validation test failed: $hmacResult"
  }
  $hmacResult
}
finally {
  Pop-Location
}
