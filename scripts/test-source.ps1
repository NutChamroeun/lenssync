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
foreach ($format in @('RGB32','NV12')) {
    $pipe = [IO.Pipes.NamedPipeServerStream]::new('LensSync.Camera.v1', [IO.Pipes.PipeDirection]::InOut, 1,
        [IO.Pipes.PipeTransmissionMode]::Byte, [IO.Pipes.PipeOptions]::Asynchronous)
    try {
        $connect = $pipe.WaitForConnectionAsync()
        $argList = @{FilePath=$probe; NoNewWindow=$true; PassThru=$true}
        if ($format -eq 'NV12') { $argList.ArgumentList = 'NV12' }
        $child = Start-Process @argList
        if (!$connect.Wait(8000)) { throw "Source did not connect ($format), exit $($child.ExitCode)" }
        if ($pipe.ReadByte() -ne 1) { throw 'Unexpected request' }
        $pipe.Write($red, 0, $red.Length)
        if (!$child.WaitForExit(10000) -or $child.ExitCode -ne 0) { throw "Media sample check failed for $format" }
        Write-Output "Verified installed COM source and named-pipe frame delivery for $format"
    } finally {
        $pipe.Dispose()
    }
}
