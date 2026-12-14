# Progress

## Status

Version 1 is live at https://web3tom.github.io/golf-swing-lab/ (spec `00_v1-site.md`, done 2026-12-14).

## Completed

- Site moved into `site/`, tests into `test/`, with the test imports pointed at `../site/`.
- `README.md`, `AGENTS.md`, `package.json`, `.gitignore` and the spec written.
- Workflow `.github/workflows/pages.yml` added: a `test` job, then a `deploy` job that publishes `site/` on pushes to `main`.
- Public repository `web3Tom/golf-swing-lab` created and GitHub Pages switched on with the workflow as its build source.
- First push deployed on the first run.
- Tag `v1.0.0` set on the commit that added this file, after its run passed.

## Checks run

| Check | Command or method | Result |
|---|---|---|
| Model tests | `node --test` | 18 pass, 0 fail |
| Script syntax | `node --check` on each file in `site/` | all pass |
| Privacy scan | staged diff searched for home paths, email addresses and token patterns | no matches outside the spec's own description of the scan |
| Workflow | run 49375981919 on commit `8563aa3` | `test` and `deploy` both passed |
| Live files | HTTP GET of the page and its six scripts | all 200, sizes equal to the local files |
| Live page | headless Chromium at 1400 px wide | no page errors, console clean, 3D view running |
| Live behaviour | read the default readouts, clicked Optimise | default 7-iron: carry 174.7 yd, peak 101 ft, lag 5.6°; optimised: carry 177.6 yd, peak 95 ft |

## Not checked

- The live page on a phone or in Firefox or Safari. Phone width was checked earlier on the local files only.
- The third-party CDNs (three.js, fonts) failing. The page has a text fallback when the 3D view cannot start; the fonts fall back to system fonts.

## Remaining

- Licence: none chosen. Until one is added the code is all rights reserved.
- The tour figures in `site/ball-flight.js` are from memory and should be checked against a published source.

## Blockers

None.
