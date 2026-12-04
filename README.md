<div align="center">
  <img src="assets/icon.png" width="88" height="88" alt="Theme Background icon" />
  <h1>Theme Background for CodexHost</h1>
  <p>A lightweight, highly customizable appearance engine for <strong>Codex Desktop</strong> &amp; <strong>CH Web</strong> — custom wallpapers &amp; videos, full palettes, 5-zone translucency, bundled offline fonts, group chat support, and an interactive pixel otter pet.</p>
  <p><strong>English</strong> · <a href="README.zh.md">简体中文</a></p>
</div>

---

## Preview

| Soft Shadow Glass Workspace (`v2.0.1`) | Theme Studio (`v2.0.1`) |
| :---: | :---: |
| ![Soft Shadow Glass workspace preview](assets/preview-main.webp) | ![Theme Studio preview](assets/preview-settings.webp) |

---

## Highlights

- **Non-Intrusive Enable & Full Customization**: Keeps the native Host appearance untouched on enable. Ships with **Soft Shadow Glass** as one ready-to-use built-in theme, plus an independent Custom Theme Studio (up to 20 themes, day/night scheduling, JSON import/export).
- **Multi-Source Backdrops**: Local `JPEG` / `PNG` / `WebP` / `GIF` / `AVIF` images (up to 20 MiB), silent looping `MP4` / `WebM` videos (up to 200 MiB), public `HTTPS` URLs, 30-image rotation pools, Mesh gradients, 4 WebGL shaders, and 6 Canvas patterns.
- **Full Palette & 5-Zone Control**: 2D HSV color wheel, HEX/RGB/HSL inputs, wallpaper color extraction, pixel eyedropper, automatic WCAG AA contrast, and independent opacity (`0–100%`), frost blur (`0–40 px`), and text outline across **Main Canvas**, **Sidebar**, **Cards & Menus**, **Composer**, and **Settings Panel** — covering main chats, settings, and **Group Chats**.
- **Bundled Offline Fonts + Local Uploads**: Ships offline with **LXGW WenKai Mono** and **Maple Mono CN** (**Regular / Medium / Italic / Bold**) alongside system typography, or load any local `WOFF2` / `WOFF` / `TTF` / `OTF` font up to 50 MiB while keeping code blocks and terminals monospace.
- **Interactive Pixel Otter Pet**: Optional 60 fps pixel Canvas otter perched on both normal and group chat composers with a host-synced single-row execution timer and automatic relative collision avoidance.
- **Pure Frontend Manifest v2**: Zero background processes, zero telemetry, O(1) streaming DOM observation, complete cleanup on disable or uninstall.

---

## Installation

### CodexHost Plugin Center (Recommended)
Open **Settings → Plugins** in **Codex Desktop** (or **Plugins → Plugin Center** in **CH Web**), search **Theme Background** (`theme-background`), and install.

### Local `.zip` Import
Download `theme-background-2.0.1.zip` from [GitHub Releases](https://github.com/TimYuhong/codexhost-theme-background/releases/latest) and import via **Import Plugin → Local .zip**.

---

## Storage & Sync

- **Theme settings, profiles, schedules & media UUIDs**: Stored in active Host extension storage (syncs across browsers on the same CH Web server; use built-in JSON import/export between Desktop and CH Web).
- **Local images, videos & fonts**: Stored strictly in local browser `IndexedDB` with zero upload; use **Link file on this device** after JSON import.

---

## Build from Source

Requires **Node.js 24 LTS**, **pnpm 10.32.1**, and **Python 3**:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm test
pnpm run build
pnpm run verify
python scripts/pack.py
```

---

## License

Extension source code is released under the [MIT License](LICENSE). Bundled offline fonts (**LXGW WenKai Mono** and **Maple Mono CN**) are licensed under the **SIL Open Font License 1.1** (see [LICENSE](LICENSE)).
