<p align="center"><img src="public/icon/holo-512.png" width="120" alt=""></p>

<h1 align="center">Worldbearer</h1>
<p align="center"><i>Carry your world. Relive your time.</i></p>

Worldbearer turns your travels and your **Google Maps Timeline** into a living globe: every trip you have made, every route you have walked or driven, replayed on a map that zooms smoothly from the whole planet down to your street.

![Atlas: visited places glowing on the hologram globe](docs/img/atlas.png)
![Titan: a bronze Atlas holding the globe](docs/img/titan.png)
![Cronos: a month being replayed, with its ribbon of trips by transport mode](docs/img/cronos.png)

<sub>Screenshots use made-up data.</sub>

Inside the app the globe is called **Atlas**, after the titan who holds up the world, and the timeline player is called **Cronos**, after the titan of time.

> 🇪🇸 Documentación del proyecto en español en [`docs/`](docs/). El código y la interfaz están en español.

## Features

- **Globe and flat map** rendered on the GPU with [MapLibre GL](https://maplibre.org/): smooth zoom from space to street level, and the globe unrolls into a world map when you switch.
- **Trips, places and homes.** Add and edit trips with an offline place search, browse every place by country, and record where you have lived, so daily life does not count as travel. Export it all to a single JSON file.
- **Streets everywhere, automatically.** Vector tiles from [OpenFreeMap](https://openfreemap.org/) cover the whole planet. Travel to Zürich, import your new timeline, and Zürich's streets are just there.
- **Cronos**: pick a month or a year and replay it. The camera follows you and adapts its zoom to how you moved: on foot, by car, train or plane. Idle time is compressed, so a night at the hotel does not take forever.
- **Search and look back.** Find any place, country or trip you have been to, and get a recap of each year with an image to share. One button hides everything but the globe.
- **Accessibility settings**: larger text, reduced motion, higher contrast and colour-blind-friendly transport colours.
- **Themes**, one click away in the toolbar:
  - **Hologram**: a cyan holographic globe on a glowing base.
  - **Titan**: a bronze Atlas in 3D, kneeling under a world carved in stone. This is the default.
  - **Space**: the real Earth seen from a satellite, a black hole in the distance, and a plain dark map up close.
  - **Navigator, Forge, Ukiyo-e, Aurora and Dunes**: a ship's cabin, a basalt cave, a woodblock print, a polar night and an endless desert.
- **Private by design.** Your timeline is processed **on your own computer** (Web Worker + IndexedDB). Nothing is uploaded anywhere. There is no account and no server.
- **Install it or just open it.** Run it in any browser, install it from there as an app that also opens offline (street maps still need a connection), or build the desktop app with [Tauri](https://tauri.app/).

## Quick start

```bash
npm install
npm run dev          # http://localhost:1420
```

Then drag your `Timeline.json` / `Cronología.json` onto the window, or use **Añadir**.

Everything you import stays in that browser (or in the desktop app) and is there next time. While developing you can also drop `atlas-viajes.json` and `Cronología.json` into `private/` (ignored by git): any browser that starts empty loads them by itself.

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

Installers are not signed, so your system will warn you the first time. Pushing a `v*` tag builds them for Windows, macOS and Linux and leaves them in a draft release.

### Web version

`npm run build` creates a static site in `dist/` that works on any host, even in a subfolder. On a public repository with Pages set to "GitHub Actions", every push to `main` publishes it.

## Project layout

```
src/
  main.ts              app shell: panels, import, settings
  map/                 map style, themes, scenery (hologram base, titan), globe-to-map animation
  timeline/            timeline import (worker), data model, Cronos player, map layers
  trips/               trips, places and homes: model, form, offline place search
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
- Place search: [GeoNames](https://www.geonames.org/) (CC BY 4.0).
- Titan theme: [*Atlas holding the Earth*](https://sketchfab.com/3d-models/atlas-holding-the-earth-32002a1de62b4b3face6dd55043b6cf6) by Wabbaboy (CC BY 4.0) and Natural Earth data (public domain). Space theme: NASA's *Blue Marble* (public domain). Details in [`CREDITOS.md`](CREDITOS.md).
- Other 3D models: [Poly Haven](https://polyhaven.com/) (CC0) and several Sketchfab authors (CC BY 4.0), listed one by one in [`CREDITOS.md`](CREDITOS.md) and in the app's theme panel.

## Free, for everyone

Worldbearer is free software: use it, clone it, build your own desktop app from it. It may accept voluntary donations in the future, never in exchange for features. Third-party models and data keep their own licenses, so keep the credits. Two models in the Dunes theme are fan-made versions of a film design: replace them before earning money with it (see [`CREDITOS.md`](CREDITOS.md)).

## Status

Early stage. The original prototype (in `legacy/`) has many more features that are being ported: see [`docs/HOJA-DE-RUTA.md`](docs/HOJA-DE-RUTA.md).

## License

[MIT](LICENSE) © 2026 Omar Teixeira. Third-party images and data keep their own licenses: see [`CREDITOS.md`](CREDITOS.md).
