# contributing

userscript that adds one download button per post with media on x; usage, settings and changelog in [README.md](README.md), how it works in [docs/how-it-works.md](docs/how-it-works.md).

## git and prs

- work on a branch, open a pr, squash-merge it (title = pr title), then delete the branch.
- ci (`.github/workflows/tests.yml`) runs `node --check` and the playwright suite on every pr, plus actionlint on the workflows. merge only when it is green.
- pin actions to a commit sha with the version as a comment (`uses: actions/checkout@<sha> # v7.0.1`).
- pr bodies carry no tool footers or tool session links.
- lasting decisions go into this file or `docs/` in the same pr that makes them.

## writing style: lowercase only

everything written in this repo is lowercase: commit messages, pr titles and bodies, issue and review comments, readmes and other docs, headings.
- this includes names and acronyms: x, twitter, github, gif, mp4, ci, pr.
- keep the original case only where changing it would break something: code, identifiers, file names and paths, commands, env vars, urls, ui strings the script shows (`Download image`), and anything inside `backticks` or code blocks.
- commits: conventional commits, lowercase subject, e.g. `fix(gif): keep frame order on long clips`.

## repo-specific rules

### tests

- run `python tests/suite.py` (all pass) before every push (setup in [tests/README.md](tests/README.md)).
- a bug fix comes with a check that fails without it; new behaviour comes with checks. the fixtures copy how x builds its pages: when x changes its markup, change the fixture first.
- the suite cannot see the real x: check user-facing changes in the real browser on both layouts before merging (see testing setup).

### releases

- every user-facing change bumps `@version` in the userscript header and adds a `### <version>` entry under `## changelog` in [README.md](README.md), in the same commit. userscript managers update from the raw github url (`@updateURL`), so a merge to `main` is a release.
- the changelog lists user-facing changes only, in plain words; no refactors, tests or ci.
- `.github/workflows/release.yml` turns a new `@version` on `main` into tag `v<version>` and a github release with that changelog entry as notes and the script attached. never tag or release by hand; a push without a version bump releases nothing.
- check changes in the real browser on both x layouts (old `#react-root` and new x-web) before merging.

### greasy fork

the metadata block is greasy fork ready (`@name`, `@namespace`, `@version`, `@description`, `@license`, `@homepageURL`, `@supportURL`). to publish and sync from this repo:

1. greasy fork → post a script → **import** and paste `https://raw.githubusercontent.com/13c37/xsave/main/xsave.user.js`.
2. on the script's admin page, enable **sync from url** (or add the greasy fork webhook to this repo) so new versions are pulled automatically.
3. use [GREASYFORK.md](GREASYFORK.md) as the additional info (markdown): sync it from `https://raw.githubusercontent.com/13c37/xsave/main/GREASYFORK.md` if the sync settings offer that, otherwise paste it.

update `GREASYFORK.md` when user-facing text changes (and paste it again if it isn't synced).

### x's two layouts

x serves the old react native client (`#react-root`, `data-testid`) or the new one (x-web: `<html data-app-version>`, no `data-testid`). both must keep working. notes and selectors: twOpenOriginalImage's [docs/x-new-ui-notes.md](https://github.com/13c37/twOpenOriginalImage/blob/main/docs/x-new-ui-notes.md); how xsave finds posts and media: [docs/how-it-works.md](docs/how-it-works.md).

### testing setup

maintainer: violentmonkey on helium (chromium, windows), 1440p at 125 % and 1080p, dark and light themes.

### related

- [twOpenOriginalImage](https://github.com/13c37/twOpenOriginalImage) is the sibling userscript (original-size images). users often run both, so neither may break the other.
- the two talk through one document event, `13c37:settings-open`: opening one settings panel closes the other. the name is a contract: change it in both scripts in the same release, never in one.
- x markup changes usually hit both scripts. after fixing a selector or layout check here, check whether twOpenOriginalImage needs the same fix.
- both repos follow one shape: readme sections (install, usage, troubleshooting, changelog, credits, license), contributing sections, `tests.yml` and `release.yml`. change shared conventions in both repos together.
- twOpenOriginalImage's [docs/x-new-ui-notes.md](https://github.com/13c37/twOpenOriginalImage/blob/main/docs/x-new-ui-notes.md) is the shared reference on x's layouts for both scripts; add findings from xsave work there, not here.
