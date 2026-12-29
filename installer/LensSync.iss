[Setup]
AppId=LensSync.Desktop
AppName=LensSync Desktop
AppVersion={#Version}
DefaultDirName={autopf}\LensSync
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.22000
PrivilegesRequired=admin
SetupIconFile=..\branding\desktop\LensSync.ico
OutputDir=..\out
OutputBaseFilename=LensSync-Setup
Compression=lzma2
SolidCompression=yes
UninstallDisplayIcon={app}\LensSync.Desktop.exe
CloseApplications=yes

[Files]
Source: "..\out\app\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
Source: "..\out\camera\Release\LensSyncCamera.dll"; DestDir: "{app}"; Flags: regserver 64bit
Source: "..\native\virtual-camera\NOTICE.txt"; DestDir: "{app}"

[Icons]
Name: "{autoprograms}\LensSync Desktop"; Filename: "{app}\LensSync.Desktop.exe"

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueName: "LensSync"; Flags: uninsdeletevalue
