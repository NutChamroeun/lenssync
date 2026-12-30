# Build from source

## Web development

Use Node 22.12+ or 24, a Java 21 JDK and Maven 3.9. From the root, start Spring with `mvn -f backend/pom.xml spring-boot:run`. In a second terminal run `npm ci` and `npm run dev` in `frontend`. Open http://localhost:5173 on that computer. HTTP camera access works on loopback only. For phones use [HTTPS](../CLOUDFLARE_TUNNEL_GUIDE.md).

Run `mvn -f backend/pom.xml clean verify`. Inside `frontend`, run `npm test`, `npm run build`, `npx playwright install chromium --only-shell`, then `npm run test:e2e` with both servers running. For a combined production instance, use `LENSSYNC_PRODUCTION=1 LENSSYNC_TEST_URL=http://localhost:9100 npm run test:e2e` in a POSIX shell. See [test coverage](TESTING.md).

## Windows development

Install current Visual Studio with the C++ desktop workload, MSVC x64, Windows 11 SDK (26100 or newer with C++/WinRT), CMake 3.24+, .NET 10 SDK, PowerShell 7, Node 24, Maven 3.9, a redistributable x64 JDK 21 such as Eclipse Temurin, WebView2 Evergreen and Inno Setup 6. Set `JAVA_HOME` to the JDK root and put `mvn.cmd` on PATH. The script prefers `JAVA_HOME_21_X64` when available. Use a Developer PowerShell prompt in the root.

```powershell
./scripts/build-windows.ps1 -Configuration Debug -NoInstaller
./artifacts/app/LensSync.Desktop.exe
```

The script builds the React production bundle for the WebView, restores the .NET projects, runs unit tests, verifies the pinned Windows Implementation Library archive, configures native CMake and runs conversion tests. It also verifies the Spring project, creates a Java runtime with jlink and checks the pinned cloudflared executable against its release digest. The output directory includes the runtime’s legal files and cloudflared license. Review redistribution terms for your chosen JDK and third-party packages before distributing a build.

Run `node scripts/test-quick.mjs artifacts/app` to repeat the loopback checks. This verifies the packaged runtime, web assets, desktop CORS, tunnel origin pinning, rejected routes and server shutdown without publishing anything. Quick mode requires the full packaged directory. Open `LensSync.sln` for managed debugging. The native project is in `native/virtual-camera`. Use the installer for the protected COM registration and test with the matching installed DLL. An unpacked debug build alone does not register devices.

## Windows release build

Set the three-part desktop and installer version in `VERSION`. From a clean checkout on Windows run the following.

```powershell
./scripts/build-windows.ps1 -Configuration Release
Get-FileHash ./artifacts/LensSync-Setup.exe -Algorithm SHA256
```

The resulting self-contained win-x64 installer is unsigned. The GitHub Actions Windows workflow uploads it after smoke tests. Download the unsigned artifact from a successful build and extract **LensSync-Setup.exe**. Use `scripts/test-installer.ps1` only on a disposable clean runner. It installs and removes the application. A machine with the camera services can also run `scripts/test-source.ps1` against the installed source with the regular app closed. Follow [signing](DRIVER_SIGNING.md) before publishing.

## Hosted production

Follow [the free deployment guide](../FREE_HOSTING_GUIDE.md). Build frontend and backend from the same revision. Leave the Dockerfiles, Render blueprints and Vercel overrides in their existing roles. A split deployment needs the exact allowed website origin on Spring. Desktop independently accepts the same website and backend origins. Never put TURN credentials, signing keys or tickets into the bundle.
