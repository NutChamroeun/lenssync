#requires -Version 7.3
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location "$PSScriptRoot/.."
$version = ([xml](Get-Content desktop/Directory.Build.props -Raw)).Project.PropertyGroup.Version
Push-Location frontend
try { npm ci --no-audit; npm run build } finally { Pop-Location }
dotnet run --project desktop/LensSync.Tests -c Release
dotnet publish desktop/LensSync.Desktop -r win-x64 -c Release --self-contained -o out/app
$tunnel = "out/app/cloudflared.exe"
Invoke-WebRequest "https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe" -OutFile $tunnel
if ((Get-FileHash $tunnel).Hash -ne "6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264") { throw "Unexpected cloudflared digest" }
Invoke-WebRequest "https://raw.githubusercontent.com/cloudflare/cloudflared/2026.12.2/LICENSE" -OutFile "out/app/cloudflared-LICENSE.txt"
cmake -S native/virtual-camera -B out/camera -A x64
cmake --build out/camera --config Release
$compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
if (!(Test-Path $compiler)) { $compiler = (Get-Command ISCC.exe).Source }
& $compiler "/DVersion=$version" installer/LensSync.iss
Get-FileHash out/LensSync-Setup.exe
