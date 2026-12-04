# Daentra Digital Twin — hackathon site

Live at https://wanderlostdesign.github.io/daentra-digital-twin/ (deployed from `wanderlostdesign/daentra-digital-twin`; this folder is a copy of that site's source). Animation source: `../twin-animation`.

Static site for GitHub Pages. No build step.

- `index.html`: overview (the idea, the dental-camera foundation, test anything, AI agents)
- `scenarios-v2.html`, `scenarios-v3.html`: timelapse versions 2 (blue, motion blur, pop-ups) and 3 (full colour), played from `assets/scenarios-v2.mp4` / `scenarios-v3.mp4`
- `scenarios.html`: "Test anything": the scenario timelapse (AI testing 10,000 what-ifs in the twin), live from `assets/lab.js` with `assets/scenarios.mp4` as fallback. Built from `../twin-animation` (`npm run build -- --minify`, copy `dist/lab.js`)
- `explore.html`: the scan on its own page. Drag to orbit, scrub the slider or press Play
- `demo/` (not in this copy; it is a build of `web/` itself): the product UI, a static build of `clear-standard/web` that calls the team API on walden (Tailscale). Visitors who aren't on the tailnet get the recorded answers, labelled offline. `demo.html` redirects here
- `scenarios.js`: the "Infinite applications" explorer. All figures are illustrative
- `assets/twin.js`: the live diorama, built from `../twin-animation` (`npm run build -- --minify`, copy `dist/app.js`)
- `assets/`: hero loop (MP4, GIF fallback) rendered from `../twin-animation`

Publish: push to GitHub, then Settings → Pages → Deploy from branch → `main` / root.
Preview locally: `python3 -m http.server 4190` and open http://localhost:4190

Rebuild the demo (from `clear-standard/web`):

    NEXT_PUBLIC_HOME_URL=../ NEXT_PUBLIC_BASE_PATH=/daentra-digital-twin/demo NEXT_PUBLIC_API_BASE=https://walden.smelt-census.ts.net:8443 NEXT_PUBLIC_USE_FIXTURES=0 npm run build
    rm -rf marketing-site/demo && cp -R out marketing-site/demo
