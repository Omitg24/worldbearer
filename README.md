<p align="center"><img src="public/icon.svg" width="96" alt=""></p>

<h1 align="center">Worldbearer</h1>
<p align="center"><i>Carry your world. Relive your time.</i></p>

Worldbearer turns your travels and your **Google Maps Timeline** into a living globe: every trip you have made, every route you have walked or driven, replayed on a map that zooms smoothly from the whole planet down to your street.

Inside the app the globe is called **Atlas**, after the titan who holds up the world, and the timeline player is called **Cronos**, after the titan of time.

> 🇪🇸 Documentación del proyecto en español en [`docs/`](docs/). El código y la interfaz están en español.

## Features

- **Globe and flat map** rendered on the GPU with [MapLibre GL](https://maplibre.org/): smooth zoom from space to street level.
- **Streets everywhere, automatically.** Vector tiles from [OpenFreeMap](https://openfreemap.org/) cover the whole planet. Travel to Zürich, import your new timeline, and Zürich's streets are just there.
- **Cronos**: pick a month or a year and replay it. The camera follows you and adapts its zoom to how you moved: on foot, by car, train or plane. Idle time is compressed, so a night at the hotel does not take forever.
- **Themes**, switchable in Settings:
  - **Hologram**: a cyan holographic globe on a glowing base.
  - **Titan** *(in progress)*: a stone colossus holding the world on its shoulders.
  - **Clean**: just the map.
- **Private by design.** Your timeline is processed **on your own computer** (Web Worker + IndexedDB). Nothing is uploaded anywhere. There is no account and no server.
- **Desktop app** with [Tauri](https://tauri.app/) (small installer, low memory), or run it in any browser.

## Quick start

```bash
npm install
npm run dev          # http://localhost:1420
```

Then drag your `Timeline.json` / `Cronología.json` onto the window, or use **Importar**.

**How to get your timeline:** on your phone, open Google Maps → your profile → Your Timeline → ⋮ → Location & privacy settings → **Export Timeline data**. The iOS export and the old Google Takeout `Records.json` are supported too.

### Tests

```bash
npm test                          # unit tests (Vitest)
npx playwright install chromium   # once
npm run test:e2e                  # browser tests (Playwright), no network needed
```

### Desktop app

Requires [Rust](https://rustup.rs/) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS.

```bash
npm run tauri dev     # desktop window with hot reload
npm run tauri build   # installer in src-tauri/target/release/bundle/
```

## Project layout

```
src/
  main.ts              app shell: panels, import, settings
  map/                 map style, themes, scenery (hologram base, titan)
  timeline/            timeline import (worker), data model, Cronos player, map layers
  trips/               trips model (grouping, legacy import)
  osm/                 on-demand street graph from Overpass, for snapping routes to roads
  store/               IndexedDB storage, backup export/import
src-tauri/             desktop wrapper
tests/                 unit tests (Vitest) and browser tests (Playwright)
legacy/                the original single-file prototype and its data pipeline (reference)
docs/                  architecture, data formats, map, themes, roadmap (Spanish)
```

## Data sources and attribution

- Map tiles: © [OpenFreeMap](https://openfreemap.org/) · © [OpenMapTiles](https://openmaptiles.org/) · © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).
- Street graph for route snapping: [Overpass API](https://overpass-api.de/) (OpenStreetMap data). Please respect its [usage policy](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html): requests are queued and cached locally.
- The Titan theme takes its inspiration from the *Farnese Atlas*, a public-domain Roman sculpture.

## Status

Early stage. The original prototype (in `legacy/`) has many more features that are being ported: see [`docs/HOJA-DE-RUTA.md`](docs/HOJA-DE-RUTA.md).

## License

[MIT](LICENSE) © 2026 Omar Teixeira
