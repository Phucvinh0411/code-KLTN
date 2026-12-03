# Runs seed.sh with Git Bash from PowerShell. Plain "bash" in PowerShell resolves to WSL, which cannot run it.
$gitBash = @(
    "$env:ProgramFiles\Git\bin\bash.exe",
    "${env:ProgramFiles(x86)}\Git\bin\bash.exe",
    "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $gitBash) {
    Write-Error "Git Bash not found. Install Git for Windows or run seed.sh from a Git Bash terminal."
    exit 1
}

& $gitBash (Join-Path $PSScriptRoot "seed.sh") @args
exit $LASTEXITCODE
