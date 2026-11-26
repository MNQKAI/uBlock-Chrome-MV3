# uBlock for Chrome (Manifest V3)

> **Works on Google Chrome (Manifest V3)** — Unlike the original Manifest V2 uBlock Origin (which Google Chrome removed support for), this open-source build uses the Manifest V3 engine (`uBlock Origin Lite` from `gorhill/uBlock`) so it runs natively on current Chrome with **zero ads**, **zero telemetry**, and **zero promotional clutter**.

## Features
- **Google Material Design 3 UI:** Redesigned in Light & Dark themes with a Chrome Settings navigation drawer, M3 toggle switches, a 4-step segmented pill slider, and Google Material Symbols icons.
- **Multi-Element Eyedropper Picker:** Stays active after clicking **Create** so you can block multiple page elements in a single session (press **X** or **Escape** when done).
- **Smart Distinguishing-Attribute Selectors:** Automatically includes `title`, `aria-label`, `alt`, `href`, `name`, `placeholder`, and `data-testid` attributes so items sharing the same classes (e.g., YouTube sidebar entries) can be isolated in one click.
- **Minimal, Distraction-Free Interface:** Removed "Report an issue" and non-functional About clutter.
- **Automatic Cross-Device Chrome Sync:** Automatically syncs settings, filter lists, per-site modes, and custom filters across your devices via Chrome Sync (`chrome.storage.sync`), even when devices are offline at different times, using a fixed Extension ID in `manifest.json`.

## Quick Install in Chrome (No Build Required)
1. Download **`uBlock-Chrome-MV3.zip`** from the [Releases](https://github.com/MNQKAI/uBlock-Chrome-MV3/releases/latest) page and extract it to a permanent folder.
2. Open `chrome://extensions` in Google Chrome and enable **Developer mode** (top right).
3. Click **Load unpacked** and select the extracted folder.

## Build from Source
See [BUILD-WINDOWS.md](BUILD-WINDOWS.md) for Windows prerequisites (`Git Bash`, `Node.js`, `jq`) and run:

```bash
./tools/make-mv3.sh chromium
```

The unpacked Chrome extension is output to `dist/build/uBOLite.chromium/`.

## License & Credits
Based on [gorhill/uBlock](https://github.com/gorhill/uBlock) by Raymond Hill, licensed under the **GNU General Public License v3.0 (GPLv3)** — see [LICENSE.txt](LICENSE.txt).
