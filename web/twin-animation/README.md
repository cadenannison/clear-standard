# Twin animations

The pixel-art operating room and every animation built from it: the hero scan, the
explore-the-scan page, three "test anything" timelapses, and the demo's loading loop.
three.js, rendered through a 64-colour pixel pass. Every frame is a pure function of
time `t`, so loops are seamless and any frame can be reproduced exactly.

## Ready-made videos (for the mobile app, slides, anywhere)

Already rendered, in `../marketing-site/assets/` and `../public/`:

| What | File | Size / loop |
| --- | --- | --- |
| Hero: camera scans the room into its twin | `marketing-site/assets/hero.mp4` (+ `hero.gif`) | 1600×900, 10 s |
| Timelapse v1: AI tests 8 scenarios, twin look | `marketing-site/assets/scenarios.mp4` | 1600×900, 12 s |
| Timelapse v2: 12 realistic scenarios, motion-blur swirl, pop-ups | `marketing-site/assets/scenarios-v2.mp4` | 1600×900, 12 s |
| Timelapse v3: v2 in full colour | `marketing-site/assets/scenarios-v3.mp4` | 1600×900, 12 s |
| Loading loop: v2 swirl, no scenario text, neutral pop-up tags | `public/twin-loading.mp4` (+ `twin-loading-poster.png`) | 1280×720, 9.6 s |

The loading loop is what the web demo plays while a question runs
(`src/components/TwinLoader.tsx`): video on top, real progress steps and a run counter
underneath. It carries no scenario wording on purpose, so it fits any question. All
figures shown in the timelapses are illustrative.

## Live (WebGL) versions

    npm i && npm run build          # dist/app.js (hero), dist/lab.js (v1), dist/lab2.js (v2, v3, loading)
    python3 -m http.server 4180

| Page | Shows | Options |
| --- | --- | --- |
| `index.html` | hero loop | `?t=6.3` freezes a frame; orbit with mouse |
| `lab.html` | timelapse v1 | `?t=` |
| `lab2.html` | timelapse v2 | `?look=color` for v3 |
| `lab3.html` | timelapse v3 | |
| `loading.html` | loading loop | |

Embedding on a page (see `../marketing-site/*.html`): a `canvas#stage` (and
`canvas#hud` for v1), then the bundle. `window.__DIORAMA_STATIC = true` disables orbit so
the page scrolls normally; `window.__DIORAMA_EMBED = true` starts frozen so the host can
drive time with `window.__diorama.seek(t)`. v2/v3/loading blend 14 renders per frame for
the motion blur, about 7 fps live, which is why the site plays their videos instead.

## Re-render a video

    BASE_URL='http://127.0.0.1:4180/lab2.html?t=0' SEL='#frame' FPS=30 OUT=export/frames node export/render.mjs
    ffmpeg -framerate 30 -i export/frames/f%04d.png -c:v libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart out.mp4

`W=1280 H=720` for other sizes. Rendering needs Google Chrome (playwright-core drives it).

## Checks

    npm test                                                    # timelines: seams, phases, counters
    node qa/loopcheck.mjs                                       # hero: seam, determinism, hand contact
    BASE_URL=http://127.0.0.1:4180/lab2.html node qa/labcheck.mjs  # timelapses: seam, determinism, shots

## Where things live

- `src/config.js`: every hero number (room, cast marks, beat sheet, scan, tags)
- `src/main.js`: hero entry · `src/lab.js` + `src/lab/`: v1 · `src/lab2.js` + `src/lab2/`: v2, v3, loading
- `src/scene/`: room, props, cast, stage (beat sheet), twin effect · `src/core/`: palette, materials, pixel post
- `DESIGN.md`: scene design · `docs/`: timelapse design and plan · `CREDITS.md`: licences (all geometry authored; MIT helpers credited)
