# Build from source

For web development use Node 22.12+ and JDK 21 with Maven 3.9+. Run `mvn clean package` in backend, then `java -jar target/lenssync-backend.jar`. In frontend run `npm ci`, `npm test` and `npm run dev`. With both running, install Playwright Chromium using `npx playwright install chromium` and run `npm run test:e2e`. The latency test stamps synthetic frames on one machine. Build production assets with `npm run build`. See the root free hosting guide for Render and Vercel environment variables.

For desktop development on Windows 11 x64, first run npm ci and npm run build in frontend to populate the local studio. Install .NET 10 SDK, Visual Studio with desktop C++ and Windows SDK, CMake 3.24+, Git, WebView2, PowerShell 7.3+ and Inno Setup 6. Open desktop/LensSync.slnx or run `dotnet run --project desktop/LensSync.Desktop`. The managed tests run via `dotnet run --project desktop/LensSync.Tests`.

From a clean checkout use `pwsh -File scripts/build-windows.ps1` for a self-contained preview in out/LensSync-Setup.exe. The script downloads the pinned filter source and uses desktop/Directory.Build.props for versioning. The Windows preview workflow archives the unsigned installer. For production, gate packaging on native and hardware tests, sign binaries before ISCC, then sign, timestamp and verify the installer. Never distribute the preview as a signed release.
