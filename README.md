# BetterSuwayomi WebUI

This repository is the **WebUI** fork for **[BetterSuwayomi](https://github.com/mr-glemsi/BetterSuwayomi)**, built on [Suwayomi-WebUI](https://github.com/Suwayomi/Suwayomi-WebUI).

## What's New in BetterSuwayomi WebUI

- **Discover & Smart Global Search:** Unified **Discover** feed with filters, grouped multi-source series picker, and improved **Smart Search** matching.
- **Cloudflare Manager:** Integrated Cloudflare status scanner and WebView verification workflow with automatic same-domain multi-language grouping (`TR, EN, +8`) so shared sites are scanned and cleared once, plus built-in WebView ad/popup blocking controls.
- **Extensions Made Easier:** Pin **favorite extensions**, filter faster, export/restore extension lists as **JSON**, install missing library extensions in one click, and install missing source extensions directly on `Source: Unknown` manga pages.
- **Library, Health & Trackers:** Combined **Library & Tracker Refresh** dialog, opt-in **Tracking** sync up to tracker progress, **Library health & audit** for missing sources, stale entries, and duplicate titles with one-click migration, **Library sorting** by community rating / tracker score / reading progress, **Library filters** by genre (`AND`/`OR`), language, minimum rating, and chapter count, and a dedicated **Tracker Lists** sidebar page with filtering, editing, removal, quick source import & bind, and `.txt`/`.csv` export.
- **Ember Orange & Theme Polish:** **Ember Orange** theme, custom BetterSuwayomi icons, WCAG AA calibrated contrast across all **14 themes** (28 variants), optional cover **Rating badges**, and cleaner unread badges / continue-reading buttons.
- **Reading, Performance & Localization:** Exact vertical scroll position resume for Webtoon/long-strip chapters, distant vertical page memory unloading, silent next-chapter prefetching, **Storage & Cache** controls with online database optimization, community manga ratings without needing a linked tracker, **Clear History** without losing read progress, reader layout refinements, estimated next-chapter release indicator, and full **Turkish** localization.

## Download

- **Windows:** Bundled in **[BetterSuwayomi Releases](https://github.com/mr-glemsi/BetterSuwayomi/releases/latest)**.
- **Standalone / Manual Server Setup:** Download `BetterSuwayomi-WebUI-v1.0.7.zip` from **[BetterSuwayomi WebUI Releases](https://github.com/mr-glemsi/BetterSuwayomi-WebUI/releases/latest)** and extract into your server's `webUI` folder (`server.webUIFlavor = CUSTOM`).

---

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
