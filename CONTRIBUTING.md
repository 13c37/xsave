# contributing

userscript that adds one download button per post with media on x; usage, settings and how it works in [README.md](README.md).

## git and prs

- work on a branch, open a pr, squash-merge it (title = pr title), then delete the branch. there is no ci.
- lasting decisions go into this file or `docs/` in the same pr that makes them.

## writing style: lowercase only

everything written in this repo is lowercase: commit messages, pr titles and bodies, issue and review comments, readmes and other docs, headings.
- this includes names and acronyms: x, twitter, github, gif, mp4, ci, pr.
- keep the original case only where changing it would break something: code, identifiers, file names and paths, commands, env vars, urls, ui strings the script shows (`Download image`), and anything inside `backticks` or code blocks.
- commits: conventional commits, lowercase subject, e.g. `fix(gif): keep frame order on long clips`.

## repo-specific rules

### releases

- every user-facing change bumps `@version` in the userscript header in the same commit. userscript managers update from the raw github url (`@updateURL`), so a merge to `main` is a release.
- check changes in the real browser on both x layouts (old `#react-root` and new x-web) before merging.

### greasy fork

the metadata block is greasy fork ready (`@name`, `@namespace`, `@version`, `@description`, `@license`, `@homepageURL`, `@supportURL`). to publish and sync from this repo:

1. greasy fork → post a script → **import** and paste `https://raw.githubusercontent.com/13c37/xsave/main/xsave.user.js`.
2. on the script's admin page, enable **sync from url** (or add the greasy fork webhook to this repo) so new versions are pulled automatically.
3. use [GREASYFORK.md](GREASYFORK.md) as the additional info (markdown): sync it from `https://raw.githubusercontent.com/13c37/xsave/main/GREASYFORK.md` if the sync settings offer that, otherwise paste it.

update `GREASYFORK.md` when user-facing text changes (and paste it again if it isn't synced).

### related

- [twOpenOriginalImage](https://github.com/13c37/twOpenOriginalImage) is the sibling userscript; the two settings panels close each other so they never stack. keep that working on both sides.
