<div align="center">

<img src="public/icon/titan-192.png" width="104" alt="">

# Worldbearer

**Carry your world. Relive your time.**

Your travels and your Google Maps Timeline on a living globe, entirely on your own computer.

[![CI](https://github.com/Omitg24/worldbearer/actions/workflows/ci.yml/badge.svg)](https://github.com/Omitg24/worldbearer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-c9963f)](LICENSE)

**[Open the app](https://omitg24.github.io/worldbearer/)** · **[Download](https://github.com/Omitg24/worldbearer/releases/latest)**

[Features](#features) · [Install](#install) · [Bring your data](#bring-your-data) · [Privacy](#privacy) · [Development](#development) · [Documentación en español](docs/)

<img src="docs/img/titan.png" alt="The Titan theme: a bronze Atlas holding a globe carved in stone, with the visited countries lit up">

</div>

Inside the app the globe is called **Atlas**, after the titan who holds up the world, and the timeline player **Cronos**, after the titan of time. The interface speaks English, Spanish, French, German, Italian and Brazilian Portuguese.

## Features

**See where you have been**

- One map from space to street level, drawn on the GPU, that unrolls from globe to flat map.
- Trips, places and homes, with an offline search of cities around the world. Visited countries light up.
- A recap of every year, with an image to share.

**Relive it**

- Pick a month or a year and Cronos replays it. The camera follows you and adapts to how you moved: on foot, by car, train or plane.
- Days at home fly by and trips take their time.
- It finds trips in your timeline that you never wrote down, and can snap your routes to real streets.

**Make it yours**

- Eight themes with their own scenery, from a Greek hall to a black hole, a ship's cabin or a woodblock print.
- Six languages: it starts in your browser's, and you can change it in Settings.
- Larger text, higher contrast, reduced motion and colour-blind-friendly colours.

<table>
  <tr>
    <td width="50%"><img src="docs/img/cronos.png" alt="Cronos replaying a month, with a ribbon of trips coloured by means of transport"></td>
    <td width="50%"><img src="docs/img/atlas.png" alt="The Hologram theme: a cyan globe over a glowing base"></td>
  </tr>
  <tr>
    <td align="center"><sub>Cronos, replaying a month</sub></td>
    <td align="center"><sub>The Hologram theme</sub></td>
  </tr>
</table>

<sub>Every screenshot uses made-up data.</sub>

## Install

**In the browser.** Open **[omitg24.github.io/worldbearer](https://omitg24.github.io/worldbearer/)**: nothing to install. To keep it as an app that also starts offline, choose "Install" in the Chrome or Edge menu, or "Add to Home Screen" in Safari. Street maps still need a connection.

**On your desktop.** Get it from the [latest release](https://github.com/Omitg24/worldbearer/releases/latest):

| System | File |
|---|---|
| Windows | `x64-setup.exe` or `.msi` |
| macOS (Intel and Apple silicon) | `universal.dmg` |
| Linux | `.AppImage`, `.deb` or `.rpm` |

The installers are not signed, so your system will warn you the first time. On Windows, choose "More info" and then "Run anyway"; on macOS, allow it in System Settings > Privacy & Security. The macOS and Linux versions have not been tested yet: if something fails, please [open an issue](https://github.com/Omitg24/worldbearer/issues).

**From the source code.** You need [Node.js](https://nodejs.org/) 22.12 or later:

```bash
git clone https://github.com/Omitg24/worldbearer.git
cd worldbearer
npm install
npm run dev          # http://localhost:1420
```

To get a desktop app, install [Rust](https://rustup.rs/) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and build it:

```bash
npm run tauri build  # installers in src-tauri/target/release/bundle/
```

`npm run build` creates a static site in `dist/` that works on any host.

## Bring your data

Just curious? Press **See an example** on the first screen: a made-up year of trips that never mixes with your data.

Your timeline lives on your phone, so export it there:

- **Android**: open the phone's **Settings** (not Google Maps), then **Location** > **Location services** > **Timeline** > **Export Timeline data**.
- **iPhone**: open Google Maps, tap your picture, then **Settings** > **Personal content** > **Export Timeline data**.

Then open Worldbearer on the same phone and choose the file, or send it to your computer and drop it on the window. Names change a little between phones; [Google's help page](https://support.google.com/maps/answer/6258979) has the current steps.

Android and iOS exports work, and so does the old `Records.json` from Google Takeout. Importing again adds the new months without losing the old ones. No timeline? Add your trips by hand.

## Privacy

There is no account, and your data never reaches any server. Your timeline is read, stored and drawn on your computer, and you can export or erase it whenever you want. Only this goes out to the internet:

| What | Where | What they can see |
|---|---|---|
| Map tiles | [OpenFreeMap](https://openfreemap.org/) | The area of the map you are looking at |
| Streets, only if you turn on "Follow the streets" | [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API) public servers ([private.coffee](https://overpass.private.coffee/), [VK Maps](https://maps.vk.com/osm/tools/overpass/)) | Squares of about 2 km along your routes, never the routes or their dates |
| Usage count, only on the website | [GoatCounter](https://www.goatcounter.com/help/privacy) | One of five words: `open`, `demo`, `import`, `play` or `recap`. Never places, dates or file names |

The usage count tells me whether anyone finds this useful. It uses no cookies or identifiers. Like any website, GoatCounter receives your IP address and browser; it keeps them in memory for up to 8 hours, to avoid counting a visit twice, and does not store the IP. Turn it off in **Settings > Data**; it starts off if your browser sends Do Not Track or Global Privacy Control. The desktop app does not count anything.

## Development

```bash
npm run check        # personal data, types and unit tests: run it before every commit
npm run test:e2e     # browser tests, no network needed (first: npx playwright install chromium)
npm run tauri dev    # desktop window with hot reload
```

Built with [MapLibre GL](https://maplibre.org/), TypeScript, Vite and [Tauri](https://tauri.app/), with no UI framework. Each folder in `src/` only uses the ones at its level or below, and a test enforces it:

```
src/
  main.ts                    creates every piece and connects them
  panels/                    one file per section of the side panel
  app/                       panel host, map setup, theme switching, import, shortcuts
  trips/  timeline/  osm/    data and logic: trips, timeline, streets
  map/                       drawing: styles, camera, themes, 3D scenery
  ui/  store/                basics: text, icons, settings, IndexedDB
```

GitHub Actions checks every code change, scans for personal data, publishes the website once CI passes (public repositories only) and turns a version tag into draft installers for Windows, macOS and Linux.

| Read more (in Spanish) | |
|---|---|
| [Architecture](docs/ARQUITECTURA.md) | Layers, data flow, performance rules, automation |
| [Data](docs/DATOS.md) | Google formats, storage, backups |
| [Map](docs/MAPA.md) | Tiles, Overpass and route matching |
| [Themes](docs/TEMAS.md) | Interface and how to add a theme |
| [Roadmap](docs/HOJA-DE-RUTA.md) | What is done and what comes next |

To add a language, copy `src/ui/locales/en.ts`, translate it and list it in `src/ui/i18n.ts`: the build fails if a sentence is missing.

Never commit a real timeline, not even in a test: use made-up data.

## Support

Worldbearer is free and unlocks nothing for donors. If you like it, you can [support it on GitHub Sponsors](https://github.com/sponsors/Omitg24).

## Credits and license

The code is [MIT](LICENSE) © 2026 Omar Teixeira: use it, change it, share it. Maps, data and 3D models belong to their authors and keep their own licenses, listed in [CREDITOS.md](CREDITOS.md). The bronze Atlas is [*Atlas holding the Earth*](https://sketchfab.com/3d-models/atlas-holding-the-earth-32002a1de62b4b3face6dd55043b6cf6) by Wabbaboy (CC BY 4.0), and the map is © [OpenMapTiles](https://openmaptiles.org/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
