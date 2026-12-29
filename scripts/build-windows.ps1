#requires -Version 7.3
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location "$PSScriptRoot/.."
$version = ([xml](Get-Content desktop/Directory.Build.props -Raw)).Project.PropertyGroup.Version
Push-Location frontend
try { npm ci --no-audit; npm run build } finally { Pop-Location }
dotnet run --project desktop/LensSync.Tests -c Release
dotnet publish desktop/LensSync.Desktop -r win-x64 -c Release --self-contained -o out/app
cmake -S native/virtual-camera -B out/camera -A x64
cmake --build out/camera --config Release
$compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
if (!(Test-Path $compiler)) { $compiler = (Get-Command ISCC.exe).Source }
& $compiler "/DVersion=$version" installer/LensSync.iss
Get-FileHash out/LensSync-Setup.exe
