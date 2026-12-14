# Repository Instructions

## Purpose

`golf-swing-lab` is a static site: an interactive 3D golf swing model with a carry optimiser.
It is public at `https://github.com/web3Tom/golf-swing-lab` and deployed to `https://web3tom.github.io/golf-swing-lab/`.

## Rules

- No build step and no runtime packages. The site is the files in `site/`, loaded as plain scripts in the order `index.html` lists them.
- Each script in `site/` is one global (`SwingModel`, `BallFlight`, `Optimizer`, `SwingStage`, `SwingCharts`) and also sets `module.exports`, so Node can test it.
- The model files (`swing-model.js`, `ball-flight.js`, `optimizer.js`) must not touch the DOM. The view files must not hold model maths.
- Run `node --test` before every commit. A push to `main` deploys, and the workflow refuses to deploy on a failing test.
- A change to model behaviour needs a test that fails without it.
- Every number the page states about the model (limits, fitted values, defaults) must match the code. Check the "How the model works" and "Assumptions and limits" sections when the model changes.
- This repository is public. No absolute personal paths, email addresses, tokens or machine-specific details in any tracked file.
- Commits use the GitHub no-reply address set in this repository's local git config.

## Conventions

- Axes: x toward the target, y toward the golfer, z up. The ball is at the origin. Lengths in metres, angles in degrees.
- Signs follow launch-monitor convention for a right-hander: path, face and plane direction positive to the right, attack angle negative when descending.
- Inputs travel as one plain object: `club`, `backPlane`, `backDir`, `shallow`, `reroute`, `lean`, `ballPos`, `shift`, `lift`, `speed`, `face`.
- Page text is plain English, one idea per sentence, with no em dashes.

## Workflow

Follow the default loop in the parent software contract: a numbered spec in `spec/`, tests first where feasible, `spec/progress.md` kept current.

## Checks

| Check | Command |
|---|---|
| Model tests | `node --test` |
| Syntax of every script | `for f in site/*.js; do node --check "$f"; done` |
| Page in a browser | `python3 -m http.server 8080 --directory site`, then open `http://localhost:8080` and confirm the console is clean |
