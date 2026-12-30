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
Copy-Item "artifacts/native/directshow/$Configuration/LensSyncCamera.dll" artifacts/
# Temporary phone links must not install a PWA or retain the ephemeral origin.
$index = 'artifacts/app/ui/index.html'
(Get-Content -Raw $index).Replace('<head>', '<head><meta name="lenssync-quick" content="true">') | Set-Content $index -Encoding utf8
# Bundle the same single-room server for the optional, user-started Quick Tunnel.
if ($env:JAVA_HOME_21_X64) { $env:JAVA_HOME = $env:JAVA_HOME_21_X64 }
if (!(Test-Path "$env:JAVA_HOME/bin/jlink.exe")) { throw 'Set JAVA_HOME to a Java 21 JDK.' }
Invoke-BuildStep mvn.cmd @('-B','-ntp','-f','backend/pom.xml','clean','verify')
Copy-Item backend/target/lenssync-backend.jar artifacts/app/
Invoke-BuildStep "$env:JAVA_HOME/bin/jlink.exe" @('--add-modules','java.se,jdk.unsupported,jdk.crypto.ec,jdk.charsets,jdk.zipfs,jdk.management,jdk.naming.dns','--no-header-files','--no-man-pages','--strip-debug','--output','artifacts/app/runtime')
Invoke-BuildStep node @('scripts/test-quick.mjs')
$helper = 'artifacts/app/cloudflared.exe'
Invoke-WebRequest 'https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe' -OutFile $helper
if ((Get-FileHash $helper).Hash -ne '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264') {
    throw 'Unexpected cloudflared digest'
}
Invoke-WebRequest 'https://raw.githubusercontent.com/cloudflare/cloudflared/2026.12.2/LICENSE' -OutFile 'artifacts/app/cloudflared-LICENSE.txt'
foreach ($file in @('ui/index.html','LensSync.Desktop.exe','LensSync.Camera.dll','WebView2Loader.dll')) {
    if (!(Test-Path "artifacts/app/$file")) { throw "Missing $file" }
}
if (!$NoInstaller) {
    $compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
    if (!(Test-Path $compiler)) { $compiler = (Get-Command ISCC.exe).Source }
    Invoke-BuildStep $compiler @("/DAppVersion=$version",'installer/LensSync.iss')
    Get-FileHash artifacts/LensSync-Setup.exe
}
