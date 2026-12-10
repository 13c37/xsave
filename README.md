# xsave

userscript for tampermonkey and violentmonkey. adds one download button to the action bar of every post with media on x.com, on both the old layout and the new x-web layout.

- **photos**: original quality (`name=orig`), real extension kept (jpg / png / webp)
- **videos**: highest-bitrate mp4
- **gifs**: converted in the browser to a real `.gif`, or kept as the raw mp4
- **multi-media posts**: every item is downloaded, quoted posts included
- **filenames**: `{user}-{id}-{n}.{ext}` by default, e.g. `jack-20-1.jpg`, customizable
- **hover label**: says what you'll get, e.g. `Download image`, `Download 20 images`, `Download 2 images + 1 video`, `Download GIF as mp4`
- **button states**: idle → loading (spinner) → done (green check) / fail (red x, resets after 3 s)

## install (windows 11)

1. install a userscript manager in your browser:
   - tampermonkey: https://www.tampermonkey.net/
   - violentmonkey: https://violentmonkey.github.io/get-it/
2. chrome / edge only: open `chrome://extensions` (or `edge://extensions`), open your manager's **details** and enable **allow user scripts** (on older versions: turn on **developer mode** instead). without this, manifest v3 browsers don't run userscripts.
3. open the script and confirm the install:
   https://raw.githubusercontent.com/13c37/xsave/main/xsave.user.js
4. reload x.com.

updates are picked up automatically from the url above.

## settings

open your userscript manager's menu on x.com and click **settings**. the panel follows x's light / dark theme, and opening it closes the settings panel of [twOpenOriginalImage](https://github.com/13c37/twOpenOriginalImage) (and vice versa) so the two never stack. **save** applies right away, **reset to defaults** refills the form and still needs a save, and `esc` closes it.

| setting | default | what it does |
|---|---|---|
| file name | `{user}-{id}-{n}` | template without extension. tokens: `{user}` handle, `{id}` post id, `{n}` media number, `{date}` post date (`yyyy-mm-dd`, utc), `{type}` `photo` / `video` / `gif`. a `/` creates subfolders in your downloads folder, e.g. `xsave/{user}/{date}-{id}-{n}`. subfolders need `GM_download`; in tampermonkey set settings → downloads → download mode to **browser api**. |
| include media of quoted posts | on | also downloads the media of a quoted post |
| save gifs as | `.gif` | `.gif` converts in the browser, `.mp4` saves x's original file (smaller, instant) |
| gif frame rate | auto | auto reads the clip's own frame rate from the mp4 (capped at 25 fps) and lowers it for long or large clips to keep files around 10–25 mb, never below 10 fps. 10 / 15 / 25 fps force a rate |

## how it works

- **capture**: hooks `fetch` and `XMLHttpRequest` in the page and parses every graphql response (`TweetDetail`, `HomeTimeline`, `HomeLatestTimeline`, `UserTweets`, `UserMedia`, `SearchTimeline`, `Likes`, bookmarks, lists, …). it also reads the graphql payloads x-web inlines into the html on a direct page load. media is stored per post id, with quoted posts linked to their parent. both the legacy shape (`legacy.extended_entities.media`) and the x-web shape (`media_entities2`) are read. if a post was missed (e.g. rendered before the hook), a click looks it up through x's public embed api (`cdn.syndication.twimg.com`), and as a last resort saves the original-size versions of the photos shown in the post.
- **injection**: on every dom change (batched per animation frame) each top-level `<article>` gets at most one button, appended to its action bar and marked with `data-xsave`. the bar is found through the like button: `data-testid="like"` on the old layout, `data-engagement-action="like"` on x-web (selectors from [control-panel-for-twitter](https://github.com/insin/control-panel-for-twitter)'s `xweb:` commits). the button is created, never cloned from x's markup, and copies icon size, hit area and colour from x's own icons in the same bar. when x recycles an article for another post, the button resets and hides if the new post has no media.
- **downloads**: `GM_download` first, with a `fetch` + blob fallback.
- **gif conversion**: the mp4 is decoded in a `<video>` element, sampled at the chosen frame rate and encoded by a small built-in encoder (median-cut palette + lzw). the encoder is created on the first gif download only. it's built in and not loaded from a cdn because x's csp (nonce-based `script-src` without `unsafe-eval`) blocks evaluating fetched code in the page.

## troubleshooting

- **two buttons on every post**: two copies of the script are installed, usually the pre-rename `X Media Downloader` next to `xsave`. delete the old one in the manager's dashboard. since 1.1.1 a second copy of xsave itself stays inactive.
- **button shows fail right away**: neither the page data nor the embed api had the post (deleted, protected or age-restricted posts). reload the page and retry.
- **nothing downloads with tampermonkey**: settings → downloads (beta) → set download mode to **browser api** and make sure `jpg`, `png`, `webp`, `mp4` and `gif` are in the whitelist. the fetch fallback covers most other cases.
- **debug**: open devtools (`f12`) → console and filter for `[xsave]`.

## changelog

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

## license

mit
