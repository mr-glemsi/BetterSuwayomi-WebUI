# BetterSuwayomi WebUI

This repository is the **WebUI** fork for **[BetterSuwayomi](https://github.com/mr-glemsi/BetterSuwayomi)**, built on [Suwayomi-WebUI](https://github.com/Suwayomi/Suwayomi-WebUI).

---

## Features Added in BetterSuwayomi WebUI

### AI Reader Controls & Status

- **Settings → AI Hub** — Tabbed hub for Upscaling, Colorization, and Live Translation with GPU/VRAM hardware checks, on-demand model downloads, GPU benchmarks, per-model **Show in reader** visibility toggles, translation provider priority routing, lookahead buffers, and cache management.
- **Reader Sidebar AI, Translation & Sharpness Controls** — One-click **Live Translation** (with inline bubble editing, original-text peek, and per-series glossary), **AI Upscale**, **AI Colorize**, and halo-free **Sharpness** controls in the reader sidebar.
- **Live Visual Feedback** — Separate bottom-left percentage progress bars for upscaling, colorization, and translation, plus 2px AI ready/processing lines above the reader progress bar.

<br>

### Reader & Viewing

- **Page Zoom & Auto-Crop** — Per-manga and per-source zoom (`50%–300%`, `Ctrl + Wheel`, `Ctrl + 0`) with one-click border auto-cropping.
- **Smooth Reading** — Exact vertical scroll position resume, distant page memory unloading, silent next-chapter prefetching, and **Clear History** without losing read progress.

<br>

### Discovery, Cloudflare & Extensions

- **Discover & Smart Search** — Unified Discover feed with filters, grouped multi-source picker, and smarter Global Search.
- **Cloudflare Manager** — Built-in scan and WebView verification workflow with multi-language domain grouping (`TR, EN, +8`) and ad/popup blocking controls.
- **Extensions** — Favorite pinning, JSON export/restore, one-click missing library extension install, and inline install on `Source: Unknown` manga pages.

<br>

### Library, Trackers & Themes

- **Library Health & Trackers** — Library health audit with one-click migration, dedicated **Tracker Lists** page (import, bind, edit, export), persistent **Community Ratings**, and advanced sorting/filtering.
- **Storage, Themes & Localization** — Storage & Cache settings with database optimization, **Ember Orange** theme, contrast-calibrated 14 themes, and full **Turkish** localization.

---

## Download

- **Windows:** Bundled in **[BetterSuwayomi Releases](https://github.com/mr-glemsi/BetterSuwayomi/releases/latest)**.
- **Standalone / Manual Server Setup:** Download `BetterSuwayomi-WebUI-v1.1.0.zip` from **[BetterSuwayomi WebUI Releases](https://github.com/mr-glemsi/BetterSuwayomi-WebUI/releases/latest)** and extract into your server's `webUI` folder (`server.webUIFlavor = CUSTOM`).

---

<details>
<summary><strong>Upstream Suwayomi-WebUI Reference & License</strong></summary>

<br>

# Suwayomi-WebUI (Upstream Reference)

This is the repository of the default client of [Suwayomi-Server](https://github.com/Suwayomi/Suwayomi-Server).

The server has this web app bundled by default and is able to automatically update to the latest versions.
Thus, there is no need to manually download any builds unless you want to host the app yourself instead of having it hosted by the Suwayomi-Server.

## Features

- Library management
    - Library page - manga management
        - Filter/Sort/Search your manga
        - Use categories to categorize your manga
        - Select manga in your library and perform actions (e.g. download, change categories, mark as read, ...) on one or multiple manga
    - Manga page - chapter management
        - Filter/Sort the chapter list
        - Select chapters and perform actions (e.g. download, bookmark, mark as read, ...) on one or multiple manga
    - Select a range of manga/chapters by using shift + left click or long press
    - Overview of duplicated manga in your library (settings > library)
- Reader
    - Desktop and Mobile UI
    - Default settings per reading mode
    - Settings per manga
    - Reading modes (Single/Double Page, Continuous Vertical/Horizontal, Webtoon)
    - Page scale modes (limit by width/height/screen, scale small pages, custom reader width)
    - Image filters
    - Customizable keybinds
    - Auto scrolling
    - Infinite chapter scrolling
    - Option to ignore duplicated chapters while reading
    - Option to automatically download next chapters while reading
    - Option to automatically delete downloaded chapters after reading them
    - ...
- Download queue
- Reading history (**rudimentary**)
- Settings per device (e.g. different reader settings for pc, phone and tablet)
- Sources
    - Migration of manga between sources
    - Hide in library manga while browsing sources
    - Save source searches to easily reuse them
    - Duplication check when adding a new manga to your library
    - Quick add/remove a manga to your library in the source browse (hover with mouse on pc or long press on touch devices)
- App updates
    - Inform about available WebUI and Server updates
    - Inform about successful WebUI and Server updates since the last time the app was used
- Themes
    - Use predefined themes
    - Create your own themes
    - Dynamic theme on manga pages

## Preview

An ongoing changelog of all relevant changes since the last stable release can be found [here](https://github.com/Suwayomi/Suwayomi-WebUI/blob/master/CHANGELOG.md)

To use the preview version you can select the PREVIEW channel in the settings of your Suwayomi-Server.
The server is then able to download and also keep the version automatically up-to-date.

Keep in mind that the preview version might need a newer version than the stable server.
In case your server is outdated, it will automatically downgrade to the latest compatible WebUI version.

Minified builds of WebUI can be found here [Suwayomi-WebUI-preview](https://github.com/Suwayomi/Suwayomi-WebUI-preview).

Additionally, there is an online build of the WebUI preview version that is available [here](https://suwayomi-webui-preview.github.io/).
_Make sure to set your Suwayomi-Server hostname in Settings or you'll get infinite loading._ Also note that its the **latest** revision of WebUI and might not work correctly if you connect to a stable build of Suwayomi-Server.

## Contributing and Technical info

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## Translation

Feel free to translate the project on [Weblate](https://hosted.weblate.org/projects/suwayomi/suwayomi-webui/)

<details><summary>Translation Progress</summary>
<a href="https://hosted.weblate.org/engage/suwayomi-webui/">
<img src="https://hosted.weblate.org/widgets/suwayomi/-/suwayomi-webui/multi-auto.svg" alt="Translation status" />
</a>
</details>

## License

    Copyright (C) Contributors to the Suwayomi project

    This Source Code Form is subject to the terms of the Mozilla Public
    License, v. 2.0. If a copy of the MPL was not distributed with this
    file, You can obtain one at http://mozilla.org/MPL/2.0/.

</details>
