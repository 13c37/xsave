# xsave

download x (twitter) photos, videos and gifs in original quality: one download button in the action bar of every post with media and in the media viewer, on the new x layout (x-web) and the old one.

[![greasy fork version](https://img.shields.io/greasyfork/v/610085?label=greasy%20fork)](https://greasyfork.org/en/scripts/610085-xsave)
[![greasy fork installs](https://img.shields.io/greasyfork/dt/610085?label=installs)](https://greasyfork.org/en/scripts/610085-xsave)
[![license: mit](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<picture>
  <source media="(prefers-reduced-motion: reduce) and (max-width: 560px)" srcset="docs/demo-phone-still.webp">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/demo-still.webp">
  <source media="(max-width: 560px)" srcset="docs/demo-phone.webp">
  <img src="docs/demo.webp" width="960" alt="demo: one click on the download button saves every photo of the post">
</picture>

<sub>demo artwork: [@hex_termina](https://x.com/hex_termina).</sub>

- **photos**: original quality (`name=orig`), real extension kept (jpg / png / webp)
- **videos**: highest-bitrate mp4
- **gifs**: converted in the browser to a real `.gif`, or kept as the raw mp4
- **multi-media posts**: every item is downloaded, quoted posts included
- **filenames**: `{user}-{id}-{n}.{ext}` by default, e.g. `jack-20-1.jpg`, customizable
- **hover label**: says what you'll get, e.g. `Download image`, `Download 20 images`, `Download 2 images + 1 video`, `Download GIF as mp4`
- **button states**: idle → loading (spinner) → done (green check) / fail (red x, resets after 3 s)

## install

1. install a userscript manager: [violentmonkey](https://violentmonkey.github.io/), [tampermonkey](https://www.tampermonkey.net/) or [scriptcat](https://docs.scriptcat.org/en/).
2. chrome / edge only: open `chrome://extensions` (or `edge://extensions`), open your manager's **details** and enable **allow user scripts** (on older versions: turn on **developer mode** instead). without this, manifest v3 browsers don't run userscripts.
3. install the script from **[greasy fork](https://greasyfork.org/en/scripts/610085-xsave)** or from the [latest github release](https://github.com/13c37/xsave/releases/latest/download/xsave.user.js), published automatically for every version ([all releases](https://github.com/13c37/xsave/releases)), then reload x.com.

<details>
<summary>recommended violentmonkey settings (optional)</summary>

violentmonkey's dashboard → **settings**, then reload the page:

| turn on | what it does |
|---|---|
| **use browser download api** | large videos start downloading right away, and subfolders in file names work |
| **alternative `<page>` mode** | the script starts before the page's own scripts. uses a bit more memory |

</details>

updates arrive automatically through your userscript manager.

want embed links and the photo viewer too? [xtweaks](https://github.com/13c37/xtweaks) has xembed, xsave and twOpenOriginalImage in one script, with a switch each. if both are installed, xtweaks leaves the download button to xsave, so nothing runs twice.

## usage

click the download button next to share: in the action bar of a post, when a video or photo is open full screen, or in the full-screen media feed. how it works inside: [docs/how-it-works.md](docs/how-it-works.md).

settings: **scripts** in x's more menu, right above settings and privacy (or the userscript manager menu → **settings**). with more than one 13c37 script installed, **scripts** lists them and each opens its own panel. the panel follows x's light / dark theme, and opening it closes the settings panels of [twOpenOriginalImage](https://github.com/13c37/twOpenOriginalImage) and [xembed](https://github.com/13c37/xembed) (and vice versa) so they never stack. changes save as you make them, **reset to defaults** asks once more before it resets, and `esc` closes it.

<img src="docs/settings.webp" alt="the xsave settings panel" width="300">

| setting | default | what it does |
|---|---|---|
| file name | `{user}-{id}-{n}` | template without extension. tokens: `{user}` handle, `{id}` post id, `{n}` media number, `{date}` post date (`yyyy-mm-dd`, utc), `{type}` `photo` / `video` / `gif`, `{filename}` x's own file name of the media (the `IMAGE_ID` in `pbs.twimg.com/media/IMAGE_ID`). a `/` creates subfolders in your downloads folder, e.g. `xsave/{user}/{date}-{id}-{n}`. subfolders need `GM_download`; in violentmonkey turn on settings → **use browser download api**, in tampermonkey set settings → downloads → download mode to **browser api**. |
| include media of quoted posts | on | also downloads the media of a quoted post |
| save gifs as | `.gif` | `.gif` converts in the browser, `.mp4` saves x's original file (smaller, instant) |
| gif frame rate | auto | auto reads the clip's own frame rate from the mp4 (capped at 25 fps) and lowers it for long or large clips to keep files around 10–25 mb, never below 10 fps. 10 / 15 / 25 fps force a rate |

## troubleshooting

- **two buttons on every post**: two copies of the script are installed, usually the pre-rename `X Media Downloader` next to `xsave`. delete the old one in the manager's dashboard. since 1.1.1 a second copy of xsave itself stays inactive.
- **button shows fail right away**: the page data had neither the post nor a photo to fall back to (deleted, protected or age-restricted posts). reload the page and retry.
- **nothing downloads with tampermonkey**: settings → downloads (beta) → set download mode to **browser api** and make sure `jpg`, `png`, `webp`, `mp4` and `gif` are in the whitelist. the fetch fallback covers most other cases.
- **large videos show up late with violentmonkey**: turn on settings → **use browser download api**. by default the file only appears once it has loaded completely; with the option the download starts right away and shows its progress in the browser.
- **debug**: open devtools (`f12`) → console and filter for `[xsave]`.

## changelog

### 1.8.14

- settings panel: a quieter look with one colour, the same as in xtweaks, in the dark and the light theme. same settings, nothing to set again.

### 1.8.13

- fix: in the row beside an open photo, the counts no longer run into the next icon because of the download button. rows in the feed look the same as before.

### 1.8.12

- the script is now built from the same source as xtweaks, so fixes reach both at once. your settings stay as they are.
- new: when x changes its page and the download button no longer finds its place, the browser console says so in one line. nothing is sent.

### 1.8.11

- fix: a post whose own media the script had missed no longer saves only the quoted post's media.
- fix: keys pressed in the open settings no longer reach x's own shortcuts behind them (`?` opened x's shortcut list).

### 1.8.10

- posts the script did not catch while the page loaded are no longer looked up through x's embed service: it only answers x's own embeds since december 2026. they come from the data x already has on the page, as since 1.8.2.
- fix: in the media viewer and the full-screen feed, such posts were saved as `x-…` instead of with the poster's handle.

### 1.8.9

- the row reads share, download, copy embed again; the swap of the last version is undone.

### 1.8.8

- the row reads share, copy embed, download now: the copy embed button and the download button swapped places, with [xembed](https://github.com/13c37/xembed) 1.0.13.

### 1.8.7

- settings open from **scripts** in x's more menu now, right above settings and privacy, instead of x's left nav. new icons, and the list of several scripts looks like x's own menus.
- until every 13c37 script is updated, older ones show in that list without an icon.

### 1.8.6

- settings: changes saved in another tab are no longer undone by the next change here.
- a file name of digits only (e.g. `2026`) works now; it broke the download before.

### 1.8.5

- settings open from **scripts** in x's left nav, right above more. with more than one 13c37 script installed, it lists them and each opens its own panel. the userscript manager menu still works.

### 1.8.4

- lighter script description.

### 1.8.3

- shorter, lowercase script description.

### 1.8.2

- videos and gifs download again for posts the script did not catch while the page loaded: x's embed service now refuses lookups, so the script reads the post from the data x already has on the page

### 1.8.1

- lighter on long timelines: the script now only looks at the posts x just changed instead of every post on the page each time, and sizes new buttons in one go, about 4x less work while scrolling

### 1.8.0

- the download button follows x's share button: every share button of a post with media gets one next to it, now also in the full-screen media feed (`/mediaviewer`), each saving the post on that screen
- in posts, the button now sits right after share and copies share's look, so it stays in place next to the buttons of the other 13c37 scripts

### 1.7.0

- the download button also shows in x's media viewer (a video or photo opened full screen), next to share, and saves that post's media

### 1.6.1

- settings panel, new layout shared by all 13c37 scripts: name (links to github) and version top left, close top right; reset to defaults bottom left, maintained by 13c37 bottom right
- changes save as you make them, no save button anymore. reset asks once more before it resets
- solid header and footer, a bit wider (600px), taller rows, keyboard focus stays in the panel; on small screens it fills the screen and fields sit under their label

### 1.6.0

- settings: the file name field shows a live example of the result, and buttons for each part (user, id, n, date, type, filename, / folder) add it where the cursor is; hover one for what it means
- settings: the header says "by 13c37" with a link to the repo, and "reset to defaults" is red

### 1.5.0

- file names: new token `{filename}`, x's own name of the photo, video or gif (e.g. `{user}_{id}-{filename}`).

### 1.4.3

- settings: the panel follows x's theme while it is open (dark ↔ light), on both layouts.

### 1.4.2

- settings: in dark mode the dropdowns and scrollbars are dark too, not light.

### 1.4.1

- the **include media of quoted posts** switch in settings can be turned off; a click used to snap it back on.
- the hover label shows what a post has (e.g. `Download 4 images`) as soon as x's data arrives, not only after the page changes again.

### 1.4.0

- the button matches x's own icons (size, hit area, colour) on both layouts.
- every post with media gets a button, also posts x-web nests inside another post.
- posts the page data missed are looked up on click through x's embed api, then taken from the photos shown in the post.

### 1.3.0

- gif frame rate **auto** (new default): uses the clip's own frame rate and lowers it for long or large clips.

### 1.2.0

- the button's hover label says what you'll get, e.g. `Download 2 images + 1 video`.

### 1.1.1

- a second installed copy of xsave stays inactive instead of adding a second button.

### 1.1.0

- settings panel: file name template, quoted posts, gif format and frame rate.

### 1.0.0

- first version: one download button per post with media; photos in original quality, highest-bitrate videos, gifs converted to `.gif`.

## credits

- **13c37** — author
- x-web selectors follow [control panel for twitter](https://github.com/insin/control-panel-for-twitter) by jonny buchanan (mit), see [docs/how-it-works.md](docs/how-it-works.md)

## license

[mit](LICENSE).
