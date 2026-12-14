# 00: Version 1 site

## Goal

Publish the swing lab as a public static site, with its source in a GitHub repository and tests that gate every deploy.

## Why

The model was built as a private page.
The owner wants it kept as a project, pushed to GitHub and reachable by anyone at no cost.

## Scope

- A project folder with the site in `site/` and the tests in `test/`.
- A public GitHub repository, `web3Tom/golf-swing-lab`.
- GitHub Pages deployment through GitHub Actions: tests first, then publish `site/`.
- A `v1.0.0` tag on the commit that is live.

## Non-goals

- No change to the model or the page's behaviour.
- No custom domain, analytics or build tooling.
- No licence choice; that is the owner's decision.

## Risks and constraints

- Free GitHub Pages needs a public repository, so every tracked file is public.
- The page loads three.js and fonts from third-party CDNs; if either is down, the 3D view or the fonts fall back.
- The tour figures in the model are from memory. The page says so.

## Acceptance criteria

- [x] `node --test` passes from the repository root.
- [x] No tracked file contains a personal path, email address or token.
- [x] The repository exists on GitHub and `main` is pushed.
- [x] The workflow run for the first push passes both jobs.
- [x] The live URL returns the page, all six scripts load, and the browser console has no errors.
- [x] The live page shows the default 7-iron result and the optimiser runs.
- [x] Tag `v1.0.0` points at the deployed commit (set after this file was committed; see `spec/progress.md`).

## Verification plan

1. Run `node --test` locally.
2. Search the staged files for `/home/`, `/Users/`, `@` addresses and token-like strings.
3. Watch the workflow run to completion.
4. Open the live URL in a headless browser, read the console, read the default readouts, click Optimise.
