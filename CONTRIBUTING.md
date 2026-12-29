# contributing

userscript that adds one download button per post with media on x; usage, settings and changelog in [README.md](README.md), how it works in [docs/how-it-works.md](docs/how-it-works.md).

## git and prs

- work on a branch, open a pr, squash-merge it (title = pr title), then delete the branch.
- ci (`.github/workflows/tests.yml`) runs `node --check` and the playwright suite on every pr, plus actionlint on the workflows. merge only when it is green.
- pin actions to a commit sha with the version as a comment (`uses: actions/checkout@<sha> # v7.0.1`).
- lasting decisions go into this file or `docs/` in the same pr that makes them.

## writing style: lowercase only

everything written in this repo is lowercase: commit messages, pr titles and bodies, issue and review comments, readmes and other docs, headings.
- this includes names and acronyms: x, twitter, github, gif, mp4, ci, pr.
- keep the original case only where changing it would break something: code, identifiers, file names and paths, commands, env vars, urls, ui strings the script shows (`Download image`), and anything inside `backticks` or code blocks.
- commits: conventional commits, lowercase subject, e.g. `fix(gif): keep frame order on long clips`.

## repo-specific rules

### build

- never edit `xsave.user.js`: it is built from [xtweaks](https://github.com/13c37/xtweaks) (`src/core.js`, `src/modules/save.js`, header with `@version` in `src/singles/xsave.js`). with both repos next to each other, run `node build.js xsave ../xsave/xsave.user.js` in xtweaks and commit the result here.
- a fix is one pr per repo, the xtweaks one is merged first. changelog, docs and this repo's suite are edited here.

### tests

- run `python tests/suite.py` and `python tests/nav_suite.py` (all pass) before every push (setup in [tests/README.md](tests/README.md)).
- a bug fix comes with a check that fails without it; new behaviour comes with checks. the fixtures copy how x builds its pages: when x changes its markup, change the fixture first.
- the suite cannot see the real x: check user-facing changes in the real browser on both layouts before merging (see testing setup).

### releases

- every user-facing change bumps `@version` in the userscript header and adds a `### <version>` entry under `## changelog` in [README.md](README.md), in the same commit. userscript managers update from the raw github url (`@updateURL`), so a merge to `main` is a release.
- the changelog lists user-facing changes only, in plain words; no refactors, tests or ci.
- `.github/workflows/release.yml` turns a new `@version` on `main` into tag `v<version>` and a github release with that changelog entry as notes and the script attached. never tag or release by hand; a push without a version bump releases nothing.

### greasy fork

published as [script 610085](https://greasyfork.org/en/scripts/610085-xsave). it syncs automatically from `https://raw.githubusercontent.com/13c37/xsave/main/xsave.user.js`, so a merged version bump reaches greasy fork without manual steps. the additional info syncs from `https://raw.githubusercontent.com/13c37/xsave/main/GREASYFORK.md`; update that file when user-facing text changes. the push webhook syncs both files on every push to `main`, so a change to `GREASYFORK.md` alone needs no version bump.

### demo

the demo is one film in two cuts, made like xtweaks' (same post, look and rules, see its [contributing](https://github.com/13c37/xtweaks/blob/main/CONTRIBUTING.md#demo)): `docs/demo.webp` (16:9, 960 px) and `docs/demo-phone.webp` (4:5, for screens up to 560 px and for greasy fork), each with a `-still` for people who turn motion off. it shows one click on the download button and the 20 saved photos. replace all four files together and keep each under 5 mb. `docs/settings.webp` is a real capture of the panel (dark theme, default settings). re-capture when the visible ui changes; no mock pages.

### x's two layouts

x serves the old react native client (`#react-root`, `data-testid`) or the new one (x-web: entry script `abs.twimg.com/x-web/x-web/entry-client*.js`, no `data-testid`). both must keep working. notes and selectors: twOpenOriginalImage's [docs/x-new-ui-notes.md](https://github.com/13c37/twOpenOriginalImage/blob/main/docs/x-new-ui-notes.md); how xsave finds posts and media: [docs/how-it-works.md](docs/how-it-works.md).

### where the button goes

the button sits right after x's share button wherever it belongs to a post with media, in an article's action bar or outside one, before the other 13c37 scripts' buttons ([x-ui-rules.md](https://github.com/13c37/xtweaks/blob/main/docs/x-ui-rules.md) rules 1–3, 5). anchor new places on share, not on routes; places without a post or without media get none. details: [docs/how-it-works.md](docs/how-it-works.md).

### testing setup

maintainer: violentmonkey on helium (chromium, windows), 1440p at 125 % and 1080p, dark and light themes.

### related

- [twOpenOriginalImage](https://github.com/13c37/twOpenOriginalImage) (original-size images) and [xembed](https://github.com/13c37/xembed) (embed links for discord) are the sibling userscripts. users often run them together, so none may break another.
- [xtweaks](https://github.com/13c37/xtweaks) holds this script's source and bundles the same code as its `save` module; how a fix moves: xtweaks' [contributing](https://github.com/13c37/xtweaks/blob/main/CONTRIBUTING.md#fixes-between-xtweaks-and-the-single-scripts).
- all of the author's userscripts (xembed, xsave, twOpenOriginalImage, xtweaks, [xshadow](https://github.com/13c37/xshadow), [streamtweaks](https://github.com/13c37/streamtweaks)) talk through one document event, `13c37:settings-open`: opening one settings panel closes the others. the name is a contract: change it in all of them in the same release, never in one.
- the "Scripts" entry in x's more menu is shared by all of the author's x scripts: whichever comes first adds it, a click fires `13c37:settings-menu` and each script adds its row (`data-13c37-settings`, `data-13c37-menu`). the block is the same in every script; contract and reference code: [xtweaks docs/x-ui-rules.md](https://github.com/13c37/xtweaks/blob/main/docs/x-ui-rules.md) rule 10. change it there first, then in every script.
- the settings panel follows the shared layout and behaviour in [xtweaks docs/settings-panel.md](https://github.com/13c37/xtweaks/blob/main/docs/settings-panel.md); change it there first, then in every script.
- how the script hooks into x's pages (anchors, post lookup, button order, feedback) follows [xtweaks docs/x-ui-rules.md](https://github.com/13c37/xtweaks/blob/main/docs/x-ui-rules.md); change it there first, then in every script.
- x markup changes usually hit all three single scripts and xtweaks. after fixing a selector or layout check here, check whether the siblings need the same fix.
- all four repos follow one shape: readme sections (install, usage, troubleshooting, changelog, credits, license), contributing sections, `tests.yml` and `release.yml`, and the github settings (description style, greasy fork as homepage, topics, the "protect main" ruleset, the greasy fork push webhook). change shared conventions in all four repos together.
- twOpenOriginalImage's [docs/x-new-ui-notes.md](https://github.com/13c37/twOpenOriginalImage/blob/main/docs/x-new-ui-notes.md) is the shared reference on x's layouts for all four scripts; add findings from xsave work there, not here.
