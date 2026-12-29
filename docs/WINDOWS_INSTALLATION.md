# Windows installation

Target Windows 11 x64 with Microsoft Edge WebView2 Evergreen Runtime. This is a development preview. Only use a build from a trusted checkout in a test environment that permits it. If Windows blocks an unsigned file, leave security enabled and use a trusted signed build.

Close meeting apps. Run LensSync-Setup.exe with administrator approval to install under Program Files and register the 64-bit COM filter. Launch LensSync Desktop from Start. No OBS installation is required. The installer does not install an audio driver.

To remove, export local recordings, turn off startup, exit the tray app and close camera consumers. Use Settings → Apps → Installed apps → LensSync Desktop → Uninstall. Inno unregisters the filter. For privacy, after backup you can remove the retained %LOCALAPPDATA%\\LensSync profile. Remove any separate audio driver through its vendor.
