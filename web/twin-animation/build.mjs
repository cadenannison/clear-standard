import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const minify = process.argv.includes('--minify');

await mkdir('dist', { recursive: true });

await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  outfile: 'dist/app.js',
  minify,
  sourcemap: minify ? false : 'inline',
  legalComments: 'none',
  logLevel: 'info',
});

// Scenario timelapse: second entry sharing the scene modules.
await build({
  entryPoints: ['src/lab.js'],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  outfile: 'dist/lab.js',
  minify,
  sourcemap: minify ? false : 'inline',
  legalComments: 'none',
  logLevel: 'info',
});

await build({
  entryPoints: ['src/lab2.js'],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  outfile: 'dist/lab2.js',
  minify,
  sourcemap: minify ? false : 'inline',
  legalComments: 'none',
  logLevel: 'info',
});

const js = await readFile('dist/app.js', 'utf8');
const safeJs = js.replace(/<\/script/gi, '<\\/script');

const css = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  html, body {
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    overflow: hidden;
    background: #ffffff;
  }
  body { -webkit-tap-highlight-color: transparent; }
  #frame {
    position: fixed;
    left: 50%;
    top: 50%;
    width: 100vw;
    height: 100vh;
    transform: translate(-50%, -50%);
    background: #ffffff;
  }
  #stage {
    display: block;
    width: 100%;
    height: 100%;
    background: #ffffff;
    image-rendering: pixelated;
    image-rendering: crisp-edges;
    outline: none;
  }
  #fallback {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background: #ffffff;
    color: #333a3d;
    font: 14px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0.02em;
    text-align: center;
    padding: 2rem;
  }
  #fallback[hidden] { display: none; }
  #hud { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
`;

function page(scriptTag) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<link rel="icon" href="data:," />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="#ffffff" />
<title>Twin Theatre — an operating room and its digital twin</title>
<style>${css}</style>
</head>
<body>
<div id="frame"><canvas id="stage" aria-label="A miniature operating room being scanned into its digital twin" tabindex="-1"></canvas></div>
<div id="fallback" hidden>This diorama needs a browser with WebGL2 enabled.</div>
${scriptTag}
</body>
</html>
`;
}

await writeFile('index.html', page('<script src="./dist/app.js"></script>'));
await writeFile('twin-theatre.html', page(`<script>${safeJs}</script>`));
await writeFile('lab.html', page('<script src="./dist/lab.js"></script>')
  .replace('<title>Twin Theatre — an operating room and its digital twin</title>', '<title>Scenario timelapse — an AI testing scenarios in the digital twin</title>')
  .replace('</canvas></div>', '</canvas><canvas id="hud" aria-hidden="true"></canvas></div>'));
for (const [file, look, title, mode] of [['lab2.html', 'twin', 'Scenario timelapse v2', ''], ['lab3.html', 'color', 'Scenario timelapse v3 (full colour)', ''], ['loading.html', 'twin', 'Twin loading loop', 'loading']]) await writeFile(file, page(`<script>window.__LAB_LOOK = '${look}'; window.__LAB_MODE = '${mode}';</script><script src="./dist/lab2.js"></script>`)
  .replace('<title>Twin Theatre — an operating room and its digital twin</title>', `<title>${title} — staff and equipment blur around the table while an AI tests scenarios</title>`)
  .replace('</canvas></div>', '</canvas><canvas id="hud" aria-hidden="true"></canvas></div>'));

console.log(`built dist/app.js (${(js.length / 1024).toFixed(0)} kB), index.html, twin-theatre.html`);
