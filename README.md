# Golf swing lab

An interactive 3D model of a golf swing, with an optimiser that searches for more carry.

Live site: https://web3tom.github.io/golf-swing-lab/

## What it does

- A stick-figure golfer with a moving chest swings a rigid club.
- The clubhead goes back on one plane and comes down on another.
- Club path, attack angle, lag, launch and ball flight are computed from that motion, not assumed.
- Change one setting and every readout shows what else moved.
- The optimiser looks for the longest carry inside a peak-height goal, a ball-first margin and a cap on lag.

Six clubs are included: driver, 3-wood, 5-iron, 7-iron, 9-iron and pitching wedge.
The golfer is right-handed.

## Run it locally

The site is static files with no build step.

```bash
python3 -m http.server 8080 --directory site
```

Then open `http://localhost:8080`.
Opening `site/index.html` directly in a browser also works.

## Run the tests

The tests need Node 20 or newer and no packages.

```bash
node --test
```

## Layout

| Path | Holds |
|---|---|
| `site/index.html` | The page: markup and styles |
| `site/swing-model.js` | Swing kinematics: body, hands, club, the two planes |
| `site/ball-flight.js` | Club data, impact (D-plane) and ball flight |
| `site/optimizer.js` | Face solver and the carry search |
| `site/stage.js` | The 3D view (three.js r128, loaded from a CDN) |
| `site/charts.js` | The two canvas charts |
| `site/app.js` | Controls, readouts and chart data |
| `test/swing-lab.test.js` | Model, flight and optimiser tests |
| `spec/` | Goals, acceptance criteria and the progress log |
| `.github/workflows/pages.yml` | Tests, then deploys `site/` to GitHub Pages |

## Deployment

Every push to `main` runs the tests.
If they pass, the workflow publishes the `site/` folder to GitHub Pages.
A failing test stops the deploy, so the live site only ever shows code that passed.

## Limits of the model

- The tour figures behind the club fits were entered from memory and are approximate.
- The model describes positions, not forces. It cannot say whether a swing is easy to make or how technique changes club speed.
- The body is a sketch. Only the chest position feeds path, attack angle and ball flight.
- Carry only: no roll, wind, turf or off-centre strikes.

The page's "Assumptions and limits" section has the full list.
