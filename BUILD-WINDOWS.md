# Building uBlock Origin Lite (MV3) on Windows

## Prerequisites
- **Git for Windows** (includes Git Bash)
- **Node.js** (v17.5.0+)
- **jq** (e.g., `winget install jqlang.jq`, with `jq.exe` on `PATH`)

## Build Steps
From Git Bash in the repository root:

```bash
git submodule update --init --depth 1 platform/mv3/extension/lib/codemirror/codemirror-ubol platform/mv3/extension/lib/s14e-serializer
./tools/make-mv3.sh chromium
```

The unpacked Chrome extension is output to:
`dist/build/uBOLite.chromium/`

## Refreshing Filter Lists
To clear cached filter lists and pull fresh versions on the next build:

```bash
rm -rf dist/build/mv3-data
./tools/make-mv3.sh chromium
```

## Loading in Chrome
1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select `dist/build/uBOLite.chromium/`
