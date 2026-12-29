[CmdletBinding()]
param([ValidateSet('Debug','Release')][string]$Configuration = 'Release', [switch]$NoInstaller)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
function Invoke-BuildStep([string]$Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool exited with $LASTEXITCODE" }
}
$version = (Get-Content VERSION -Raw).Trim()
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Expected a numeric three-part version' }
New-Item -ItemType Directory -Force artifacts | Out-Null
Invoke-BuildStep npm.cmd @('--prefix','frontend','ci','--no-audit','--no-fund')
Invoke-BuildStep npm.cmd @('--prefix','frontend','test')
Invoke-BuildStep npm.cmd @('--prefix','frontend','run','build')
Invoke-BuildStep dotnet @('build','LensSync.sln','-c',$Configuration)
Invoke-BuildStep dotnet @('test','desktop/LensSync.Tests','-c',$Configuration,'--no-build')

$wil = 'https://api.nuget.org/v3-flatcontainer/microsoft.windows.implementationlibrary/1.0.260126.7/microsoft.windows.implementationlibrary.1.0.260126.7.nupkg'
Invoke-WebRequest -Uri $wil -OutFile artifacts/wil.zip
if ((Get-FileHash artifacts/wil.zip).Hash -ne '7d67bc71dd0edc342db44ea0334ac9b6a1776514f81694b0b5b3c7ac9d608e42') {
    throw 'Unexpected WIL package digest'
}
Expand-Archive artifacts/wil.zip -DestinationPath artifacts/wil -Force
$headers = (Resolve-Path artifacts/wil/include).Path
Invoke-BuildStep cmake @('-S','native/virtual-camera','-B','artifacts/native','-A','x64',"-DWIL_INCLUDE=$headers")
Invoke-BuildStep cmake @('--build','artifacts/native','--config',$Configuration,'--parallel','2')
Invoke-BuildStep ctest @('--test-dir','artifacts/native','-C',$Configuration,'--output-on-failure')
if (Test-Path artifacts/app) {
    Move-Item artifacts/app ("artifacts/previous-" + [guid]::NewGuid())
}
Invoke-BuildStep dotnet @('publish','desktop/LensSync.Desktop','-c',$Configuration,'-r','win-x64','--self-contained','true','-o','artifacts/app','-p:DebugType=None')
Copy-Item "artifacts/native/$Configuration/LensSync.Camera.dll" artifacts/app/
foreach ($file in @('ui/index.html','LensSync.Desktop.exe','LensSync.Camera.dll','WebView2Loader.dll')) {
    if (!(Test-Path "artifacts/app/$file")) { throw "Missing $file" }
}
if (!$NoInstaller) {
    $compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
    if (!(Test-Path $compiler)) { $compiler = (Get-Command ISCC.exe).Source }
    Invoke-BuildStep $compiler @("/DAppVersion=$version",'installer/LensSync.iss')
    Get-FileHash artifacts/LensSync-Setup.exe
}
