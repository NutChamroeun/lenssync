# Synthetic source check on a machine with the LensSync COM DLL installed.
$ErrorActionPreference = 'Stop'
if (!(Test-Path "$env:windir\System32\mfsensorgroup.dll")) {
    Write-Warning 'Windows Media Foundation camera services unavailable. Source test skipped.'
    return
}
$probe = "$PSScriptRoot\..\artifacts\native\Release\SourceTest.exe"
$red = [byte[]]::new(1280 * 720 * 4)
[Array]::Fill[byte]($red, 255, 0, 1)
for ($size=4; $size -lt $red.Length; $size*=2) {
    [Array]::Copy($red,0,$red,$size,[Math]::Min($size,$red.Length-$size))
}
foreach ($fps in @(30,60)) {
foreach ($format in @('RGB32','NV12')) {
    $pipe = [IO.Pipes.NamedPipeServerStream]::new('LensSync.Camera.v1', [IO.Pipes.PipeDirection]::InOut, 1,
        [IO.Pipes.PipeTransmissionMode]::Byte, [IO.Pipes.PipeOptions]::Asynchronous)
    try {
        $connect = $pipe.WaitForConnectionAsync()
        $argList = @{FilePath=$probe; NoNewWindow=$true; PassThru=$true}
        $argList.ArgumentList = @($format, [string]$fps)
        $child = Start-Process @argList
        if (!$connect.Wait(8000)) { throw "Source did not connect ($format), exit $($child.ExitCode)" }
        if ($pipe.ReadByte() -ne 1) { throw 'Unexpected request' }
        $pipe.Write($red, 0, $red.Length)
        if (!$child.WaitForExit(10000) -or $child.ExitCode -ne 0) { throw "Media sample check failed for $format at $fps FPS" }
        Write-Output "Verified installed COM source and named-pipe frame delivery for $format at $fps FPS"
    } finally {
        $pipe.Dispose()
    }
}

}

# A Server SKU or noninteractive runner can expose MF without a usable
# Frame Server. Keep the COM probe above mandatory where MF is present.
$installedDll = Join-Path $env:ProgramFiles 'LensSync\LensSync.Camera.dll'
if (!(Test-Path -LiteralPath $installedDll)) { throw 'Missing installed camera DLL' }
$os = Get-CimInstance Win32_OperatingSystem
Write-Output "Checking session camera on $($os.Caption) from $installedDll"
$device = Start-Process -FilePath $probe -ArgumentList '--device',('"{0}"' -f $installedDll) -PassThru -NoNewWindow
if (!$device.WaitForExit(20000)) { throw 'Camera registration did not finish' }
if ($device.ExitCode -eq 77) {
    $denied = $false
    foreach ($root in @('HKLM:', 'HKCU:')) {
        $consent = "$root\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\webcam"
        foreach ($key in @($consent, "$consent\NonPackaged")) {
            $value = (Get-ItemProperty -LiteralPath $key -Name Value -ErrorAction SilentlyContinue).Value
            if ($value -eq 'Deny') { $denied = $true }
            if ($value) { Write-Output "Camera privacy $key = $value" }
        }
    }
    Get-Service -Name FrameServer,FrameServerMonitor -ErrorAction SilentlyContinue | Format-Table Name,Status,StartType
    if ($os.ProductType -eq 1 -or !$denied) { throw 'Unexpected camera registration denial' }
    Write-Warning 'This host cannot start a session camera. Windows client enumeration remains unverified.'
} elseif ($device.ExitCode -ne 0) {
    throw 'Session camera registration, enumeration or removal failed'
}
