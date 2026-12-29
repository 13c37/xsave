# goals

working means: one click saves all media of a post in the best quality, in both layouts, and nobody has to report a breakage first.

| part | number | today | target | how to measure |
|---|---|---|---|---|
| **whole project** | things the script needs from x and the gif converter that still work | 3 of 3 (2026-12-29) | 3 of 3 | `node tests/canary.js` in xtweaks, count `PASS` on the `x:` and `gif converter:` lines |
| breakage | open github issues reporting something broken | 0 (2026-12-29) | 0 | `gh issue list -R 13c37/xsave --state open` |
| copy in xtweaks | canary sync check for this script | 1 of 1 (2026-12-29) | 1 of 1 | `node tests/canary.js` in xtweaks, line `in sync with xsave` |
| live check | media kinds (photo, several, video, gif) that download correctly | not measured, needs a pass in a real browser on both layouts | all, before each release | released version in violentmonkey, download one of each |
