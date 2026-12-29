# Read-only check of the Windows Plug and Play endpoint registrations.
# It never activates a microphone, records sound or changes a default device.
[CmdletBinding()]
param([switch]$RequireCable)
$ErrorActionPreference = 'Stop'
$endpoints = @(Get-CimInstance Win32_PnPEntity -Filter "PNPClass = 'AudioEndpoint'" |
    Where-Object { $_.Present -and $_.ConfigManagerErrorCode -eq 0 -and
        $_.Name -match 'VB-Audio (Virtual )?Cable|LensSync Virtual (Cable|Microphone)' })
$render = @($endpoints | Where-Object { $_.DeviceID -like 'SWD\MMDEVAPI\{0.0.0.*' })
$capture = @($endpoints | Where-Object { $_.DeviceID -like 'SWD\MMDEVAPI\{0.0.1.*' })
if (!$RequireCable -and !$endpoints.Count) {
    Write-Warning 'No supported cable endpoints found. Virtual microphone registration unverified.'
    return
}
if (!$render.Count -or !$capture.Count) {
    throw 'Both playback and recording endpoints are required. Check VB-CABLE in Windows Sound.'
}
Write-Output 'Verified cable playback and recording endpoint registrations. Test audio separately.'
