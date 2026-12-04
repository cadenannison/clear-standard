// Builds ClinicTwin/Router/router.js from the web UI's question router, so the phone routes
// typed questions exactly as the browser does. The app runs it in JavaScriptCore.
//   node scripts/sync-router.mjs          write
//   node scripts/sync-router.mjs --check  fail if the copy has drifted
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../../web/src/lib/router.ts');
const dst = resolve(here, '../ClinicTwin/Router/router.js');
const ts = createRequire(resolve(here, '../../web/package.json'))('typescript');
const { outputText } = ts.transpileModule(readFileSync(src, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const body = `// Generated from web/src/lib/router.ts by ios/scripts/sync-router.mjs. Do not edit.\n${outputText}`;
if (process.argv.includes('--check')) {
  if (!existsSync(dst) || readFileSync(dst, 'utf8') !== body) {
    console.error('ios/ClinicTwin/Router/router.js is out of date. Run: node ios/scripts/sync-router.mjs');
    process.exit(1);
  }
  console.log('router: in sync');
} else {
  writeFileSync(dst, body);
  console.log('router: wrote ios/ClinicTwin/Router/router.js');
}
