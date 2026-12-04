# Credits

No third-party models, textures, HDRIs, fonts, logos or animation clips are
used. Every asset was authored for this scene, under the brief's rule that all
characters and props must be original (no logos, brand names or recognisable
characters).

| Asset | File | Source | Author | Licence |
| --- | --- | --- | --- | --- |
| room, table, lights, monitors, IV pole, cart, Mayo stand, stool, scanner, instrument | `src/scene/room.js`, `src/scene/props.js` | authored | this project | project-owned |
| monitor screens, data tags | `src/scene/screens.js`, `src/scene/twin.js` | drawn at runtime on canvas | this project | project-owned |
| clothed figure rig | `src/scene/peopleModel-street.js` | Diorama skill template | Nehal Kanak (sloemo) | MIT |
| pixel post pass, palette/camera/lighting/orbit/detail/pose helpers | `src/core/*.js`, `src/scene/{camera,lighting,orbit,detail,poses}.js` | Diorama skill templates | Nehal Kanak (sloemo) | MIT |
| three.js 0.170 | bundled in `dist/app.js` | npm | three.js authors | MIT |

## Edits to skill templates

- `palette.js` replaced with a 64-entry OR palette (named `C` map).
- `camera.js`: fit points for this slab, calibrated fill / subjectScale, and a
  target-centring pass so the diorama is centred in the 16:9 frame.
- `lighting.js`: brighter hemisphere and a higher sun for a white interior.
- `peopleModel-street.js` unchanged; caps/masks/loupes are added in `cast.js`.
- `post.js` unchanged.

Fonts: screen and tag text uses the viewer's generic `monospace` font at
render time; no font file is embedded.
