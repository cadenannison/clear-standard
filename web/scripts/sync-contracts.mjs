// Copies the frozen contract (../contracts/types.ts) into the app verbatim.
// web/README.md: "Copy contracts/types.ts directly into the frontend. Do not hand-edit the copy."
//   node scripts/sync-contracts.mjs          copy
//   node scripts/sync-contracts.mjs --check  fail if the copy has drifted
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../../contracts/types.ts');
const dst = resolve(here, '../src/contracts/types.ts');
const body = readFileSync(src, 'utf8');
if (process.argv.includes('--check')) {
  if (!existsSync(dst) || readFileSync(dst, 'utf8') !== body) {
    console.error('web/src/contracts/types.ts is out of date. Run: npm run sync-contracts');
    process.exit(1);
  }
  console.log('contracts: in sync');
} else {
  writeFileSync(dst, body);
  console.log('contracts: copied contracts/types.ts -> web/src/contracts/types.ts');
}
