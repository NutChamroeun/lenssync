#ifndef AppVersion
  #error Supply /DAppVersion from VERSION
#endif
[Setup]
AppId=LensSync.Desktop
AppName=LensSync Desktop
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}.0
DefaultDirName={autopf}\LensSync
DefaultGroupName=LensSync
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.22000
PrivilegesRequired=admin
SetupIconFile=..\branding\desktop\LensSync.ico
UninstallDisplayIcon={app}\LensSync.Desktop.exe
OutputDir=..\artifacts
OutputBaseFilename=LensSync-Setup
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no

[Files]
Source: "..\artifacts\LensSyncCamera.dll"; DestDir: "{app}"; Flags: ignoreversion regserver 64bit restartreplace uninsrestartdelete
Source: "..\native\virtual-camera\directshow\NOTICE.txt"; DestDir: "{app}\licenses"; DestName: "LICENSE-UnityCapture.txt"
Source: "..\artifacts\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs restartreplace uninsrestartdelete
Source: "..\native\virtual-camera\LICENSE-VCamSample.txt"; DestDir: "{app}\licenses"
Source: "..\docs\*.md"; DestDir: "{app}\docs"; Flags: skipifsourcedoesntexist

[Icons]
Name: "{group}\LensSync Desktop"; Filename: "{app}\LensSync.Desktop.exe"
Name: "{group}\Uninstall LensSync"; Filename: "{uninstallexe}"

[Registry]
Root: HKLM64; Subkey: "Software\Classes\CLSID\{{761E0D51-B679-4563-85AD-A639C04C29D2}"; ValueType: string; ValueData: "LensSync Virtual Camera"; Flags: uninsdeletekey
Root: HKLM64; Subkey: "Software\Classes\CLSID\{{761E0D51-B679-4563-85AD-A639C04C29D2}\InprocServer32"; ValueType: string; ValueData: "{app}\LensSync.Camera.dll"
Root: HKLM64; Subkey: "Software\Classes\CLSID\{{761E0D51-B679-4563-85AD-A639C04C29D2}\InprocServer32"; ValueType: string; ValueName: "ThreadingModel"; ValueData: "Both"
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "LensSync"; Flags: uninsdeletevalue

[Run]
Filename: "{app}\LensSync.Desktop.exe"; Description: "Open LensSync Desktop"; Flags: postinstall nowait skipifsilent runasoriginaluser
