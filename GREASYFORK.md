**one download button per post with media on x.com.** original-quality photos, highest-bitrate videos, and gifs as real `.gif` files, with one click.

<img src="https://raw.githubusercontent.com/13c37/xsave/main/docs/demo-phone.webp" alt="demo: one click on the download button saves every photo of the post" width="540">

<sub>demo artwork: @hex_termina</sub>

<img src="https://raw.githubusercontent.com/13c37/xsave/main/docs/settings.webp" alt="the xsave settings panel" width="300">

**works on the new x layout** (the x-web redesign rolling out since november 2026) **and the old one.** nothing to set up.

### what you get
- **photos** in original quality (`name=orig`), real extension kept (jpg / png / webp)
- **videos** as the highest-bitrate mp4
- **gifs** converted in the browser to a real `.gif`, or kept as x's mp4
- **every item** of a post, media of quoted posts included (can be turned off)
- **file names** like `jack-20-1.jpg`, customizable with `{user}`, `{id}`, `{n}`, `{date}`, `{type}`, `{filename}` and subfolders
- the button matches x's own icons and its hover label says what you'll get, e.g. `Download 2 images + 1 video`

### usage
- click the download button next to share: in a post's action bar, in the full-screen viewer and in the full-screen media feed
- settings: **scripts** in x's more menu (or the userscript manager menu → **settings**)
- violentmonkey: for subfolders and downloads that start right away, turn on settings → **use browser download api**
- tampermonkey: for subfolders, set settings → downloads → download mode to **browser api**

### related
- [twOpenOriginalImage](https://greasyfork.org/en/scripts/606352-twopenoriginalimage): open all photos of a post in original size.
- [xembed](https://greasyfork.org/en/scripts/610190-xembed): copy post links as embed links (vxtwitter, fixupx or your own domain) for discord.
- [xtweaks](https://greasyfork.org/en/scripts/610378-xtweaks): all three in one script, with a switch each.

the settings panels close each other.

source, changelog & bug reports: [github.com/13c37/xsave](https://github.com/13c37/xsave)
