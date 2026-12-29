# LensSync

**Your phone. Your webcam. Anywhere.**

![LensSync on dark and light surfaces, app icon and one-color mark](branding/preview.png)

These names and assets cover the web studio and planned desktop integration. The desktop and virtual device names are reserved for native builds.

## Product names

[The names in JSON](branding/lenssync.json) are available to build scripts and application code.

| Use | Value |
| --- | --- |
| Application | LensSync |
| Local directory | `LensSync/` |
| GitHub repository | `lenssync` |
| Frontend package | `lenssync-frontend` |
| Backend artifact | `lenssync-backend` |
| Java package | `com.lenssync` |
| Desktop application | LensSync Desktop |
| Camera display name | LensSync Virtual Camera |
| Microphone display name | LensSync Virtual Microphone |
| Windows installer filename | `LensSync-Setup.exe` |
| Environment variable prefix | `LENSSYNC_` |
| Docker service prefix | `lenssync-` |

## Artwork

- Use the [full-color mark](branding/web/icons/lenssync.svg) or the [one-color mark](branding/artwork/lenssync-mono.svg) on its own. Two arrows circle an L and a lens. At small sizes, use [the simplified favicon](branding/web/icons/favicon.svg).
- Use the horizontal logo on [dark](branding/artwork/lenssync-on-dark.svg) or [light](branding/artwork/lenssync-on-light.svg) backgrounds. The lettering is drawn as paths, so it needs no font installation. Leave at least one quarter of the symbol width clear on each side.
- Use electric blue `#1161FF` and violet `#7545FF` as accents. The dark surface is `#090E1E` and the light surface is `#F6F8FF`. Use the foreground and action color pairs in [lenssync.css](branding/web/lenssync.css) for text and controls.
- Windows and installer resources can use [LensSync.ico](branding/desktop/LensSync.ico). macOS bundles can use [LensSync.icns](branding/desktop/LensSync.icns). For Linux, use the SVG or [512 px PNG](branding/web/icons/icon-512.png).

## Web integration

![Dark and light loading screens](branding/loading-preview.png)

[loading.html](branding/web/loading.html) demonstrates the browser title, icon links, theme colors and accessible loading state. It stays visible until the host application replaces it. The stylesheet follows the system theme and honors reduced motion. Set `data-theme="light"` or `data-theme="dark"` on the `.lenssync` element to override the system preference.

Serve the sample from the kit root with `python3 -m http.server 5173 --bind 127.0.0.1 --directory branding/web` and open [the loading screen](http://127.0.0.1:5173/loading.html).

The React application uses its own [entry point](frontend/index.html) and responsive loading and reconnect states. The web app ships a copy of the icons and manifest under `frontend/public` for independent Vercel builds. Keep the manifest in sync with the sample.

## Source rename

Use a clean source export without secrets, dependencies or build output. The tool accepts the current product name as a single word in its original capitalization. Run it first without an output path to preview the changes. The second command writes a review copy into an unused directory outside the source tree.

```sh
python3 tools/rebrand.py "$SOURCE_TREE" "$CURRENT_NAME"
python3 tools/rebrand.py "$SOURCE_TREE" "$CURRENT_NAME" --output "$REVIEW_DIR/LensSync"
```

The output parent must exist. The tool adjusts paths and text, including common package, class, variable and installer names. It preserves line endings and file permissions. It skips Git metadata, `node_modules`, `.venv`, `__pycache__`, `.gradle` and `.next`. It stops on symlinks, path collisions and detected embedded names in binary files. Inspect images, unsupported encodings and compressed resources separately.

Review the changes before merging. The tool cannot infer unrelated names, replace existing artwork, rename a remote repository, or change deployed settings. Check the Java package and source directories, regenerate package locks where required, and update service references, CI variables and installer metadata together. Retain persistent device identifiers, app identity, signing configuration and stored settings needed for upgrades. Rebuild and test camera and microphone selection, pairing, streaming, installation and upgrades on the supported platforms.

## Rebuild and test the kit

`node tools/build-icons.mjs` renders horizontal logos and platform icons from the SVG sources. It uses Node.js 18+, Inkscape 1.2+ and ImageMagick 7. Generated assets are included. The build also copies the full icon set into the React public folder.

`python3 -B tools/test_rebrand.py` runs the rename tests on a temporary fixture using Python 3.10+.
