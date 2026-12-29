# Run only on a fresh GitHub-hosted Windows runner.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'Use a disposable GitHub-hosted test machine'
}
$target = Join-Path $env:ProgramFiles 'LensSync'
$key = 'HKLM:\SOFTWARE\Classes\CLSID\{A3EC6127-92AD-4999-8666-912BD3E70010}\InprocServer32'
if ((Test-Path $target) -or (Test-Path $key)) { throw 'Existing installation' }
function Invoke-Setup([string]$File) {
    $process = Start-Process -FilePath $File -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-' -PassThru -Wait
    if ($process.ExitCode -ne 0) { throw "Setup failed with exit code $($process.ExitCode)" }
}
Invoke-Setup "$PWD\out\LensSync-Setup.exe"
try {
    if (!(Test-Path $key)) { throw 'Missing camera registration' }
    if (!(Test-Path "$target\LensSync.Desktop.exe")) { throw 'Missing desktop executable' }
    if (!(Test-Path "$target\Studio\index.html")) { throw "Missing offline studio" }
    if (!(Test-Path "$target\cloudflared.exe")) { throw "Missing phone link helper" }
    & ./out/camera/Release/CameraProbe.exe
    if ($LASTEXITCODE -ne 0) { throw "DirectShow probe exited with $LASTEXITCODE" }
    python scripts/test-camera.py
    if ($LASTEXITCODE -ne 0) { throw "FFmpeg could not receive camera frames" }
} finally {
    Invoke-Setup "$target\unins000.exe"
}
if ((Test-Path $key) -or (Test-Path "$target\LensSyncCamera.dll")) { throw 'Incomplete removal' }
