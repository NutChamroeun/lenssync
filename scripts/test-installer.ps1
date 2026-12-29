# Only for a fresh, isolated Windows CI machine without an existing installation.
$ErrorActionPreference = 'Stop'
$root = "$env:ProgramFiles\LensSync"
$key = 'HKLM:\SOFTWARE\Classes\CLSID\{761E0D51-B679-4563-85AD-A639C04C29D2}'
if ((Test-Path $root) -or (Test-Path $key)) { throw 'Requires a clean Windows runner' }
function Invoke-Setup([string]$File) {
    $process = Start-Process -FilePath $File -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-' -PassThru -Wait
    if ($process.ExitCode -ne 0) { throw "Unexpected installer exit $($process.ExitCode)" }
}
Invoke-Setup "$PSScriptRoot\..\artifacts\LensSync-Setup.exe"
$path = (Get-Item "$key\InprocServer32").GetValue('')
if ($path -ne "$root\LensSync.Camera.dll" -or !(Test-Path $path)) { throw 'Wrong camera COM path' }
if (!(Test-Path "$root\ui\index.html")) { throw 'Missing web bundle' }
& "$PSScriptRoot\test-source.ps1"
Invoke-Setup "$root\unins000.exe"
if ((Test-Path $key) -or (Test-Path $path)) { throw 'Camera registration or binary remained after uninstall' }
