# tests

release checks: the userscript runs on simulated x.com pages in headless chromium, for the old layout (`fixture.html`, `#react-root` with `data-testid`) and the x-web layout (`fixture_new.html`). graphql responses, photos and videos are served locally; the userscript manager's `GM_*` functions are stand-ins that record downloads instead of saving files. no real x traffic.

```
pip install -r tests/requirements.txt
python -m playwright install chromium
python tests/suite.py
python tests/nav_suite.py
```

`python tests/suite.py path/to/other.user.js` runs the checks against another copy of the script, e.g. the one on `main`, to see whether a check catches a bug.

covers: one button per post with media on both layouts (none on text posts, quoted posts or outer articles), labels, icon size and colour taken from x's own icons, graphql capture over fetch and xhr in both json shapes, the inline ssr payload, quoted media, highest-bitrate video, the relay store and dom fallbacks, no request to x's embed api, the fail state and its reset, recycled articles, the `GM_download` → blob fallback, the settings panel (defaults, theme, also when x switches it while the panel is open, save, reset, esc, closing on the shared `13c37:settings-open` event, file name template and sanitising), gif conversion (frame count, delay, auto and forced fps, mp4 fallback), a second copy of the script, and page errors.

`clip.mp4` is the gif test clip: 64x48, 20 fps, 2 s. it is vp9 because playwright's chromium has no h264. made with

```
ffmpeg -f lavfi -i testsrc=size=64x48:rate=20:duration=2 -c:v libvpx-vp9 -pix_fmt yuv420p -movflags +faststart -map_metadata -1 -fflags +bitexact tests/clip.mp4
```

`python tests/nav_suite.py` checks the **scripts** entry in x's more menu (`nav_fixture.html`, both layouts): one copy of x's settings row right above it with its own icon and no link, x's menu closing, the panel opening at once with one script and holding the focus, the shared list with two where x's menu was, arrow keys in both, closing, x re-rendering its rows, and an older script's nav entry staying hidden.
