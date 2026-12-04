// Checks the free-text router: supported questions map to their scenario and
// unsupported ones return null. Transpiles router.ts with the installed TypeScript.
//   node scripts/check-router.mjs
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(read('../src/lib/router.ts'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { routeQuestion, SCENARIO_LABEL } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);

const supported = [
  ...JSON.parse(read('../../contracts/scenarios.json')).map((s) => [s.question, s.scenario_id]),
  ...Object.entries(SCENARIO_LABEL).map(([id, label]) => [label, id]),
  ['We just let Sarah go', 'fire_sarah'],
  ["What is the impact of Sarah's departure over the next 90 days?", 'fire_sarah'],
  ['What happens if Sarah quits?', 'fire_sarah'],
  ['Sarah Chen resigned yesterday', 'fire_sarah'],
  ['Why is OR-3 running late?', 'or3_bottleneck'],
  ['How can we fix the afternoon delays in orthopedics?', 'or3_bottleneck'],
  ['Should we hire more nurses?', 'add_staff_10pct'],
  ['Would adding 10% more nurses help?', 'add_staff_10pct'],
  ['Is it worth hiring 10 percent more RNs?', 'add_staff_10pct'],
  ['What happens if Sarah gets fired?', 'fire_sarah'],
  ['If we let Sarah go, what breaks?', 'fire_sarah'],
  ['Sarah is leaving next month. Impact?', 'fire_sarah'],
  ['Can cameras cut our supply waste?', 'cv_supply_savings'],
  ['What if we sell surgical parts to patients in the lobby?', 'vending_machine'],
];

const unsupported = [
  'What if we fire a surgeon?',
  "We just fired Joanna, what's going to happen?",
  'Should we open a fifth operating room on weekends if cases run late?',
  'How much gauze should we order?',
  'What if Sarah Connor quits?',
  'Should we give Sarah a raise?',
  'We fired Sarah and our surgeon',
  'Why is OR-2 running late?',
  'Should we raise prices because ortho is slow?',
  'Why is the mail late?',
  'Should we close OR-3 because it runs late?',
  'What if we increase nursing staff by 30%?',
  'What if we cut nursing staff by 10%?',
  'Should we hire another surgeon?',
  'Should we put a snack vending machine in the lobby?',
  'What is in the supply closet?',
  'There was a fire in the lobby',
  'Why is OR-3 running late in the mornings?',
  'Why are cardiology cases in OR-3 late?',
  'Why are we behind on OR-3 maintenance?',
  'Why are ortho surgeons late?',
  'What if we lose Sarah and Mike?',
  'What if we fire Sarah, Mike and Ana?',
  'What if we add 2 more nurses?',
  'Should we hire travel nurses at 10%?',
  'What if supply costs rise 10%?',
  'What if we cut supply costs by switching vendors?',
  'What if we fire Sarah and hire a sterile tech?',
  'Is OR-3 on time today?',
  '',
];

const cases = [...supported, ...unsupported.map((q) => [q, null])];
const failures = cases.filter(([q, want]) => routeQuestion(q) !== want);
for (const [q, want] of failures) {
  console.error(`router: "${q}" -> ${routeQuestion(q)}, expected ${want}`);
}
if (failures.length) process.exit(1);
console.log(`router: ${cases.length} cases pass`);
