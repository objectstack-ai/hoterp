#!/usr/bin/env node
// `pnpm lint`: `objectstack lint --strict`, with which every warning fails, but for one warning about the hooks that are named here.
//
// PLATFORM-GAP objectstack-ai/objectstack#45622: the platform warns of a hook whose script is over 8 KB, and one hook cannot be excepted. These are that large because
// they check what the document of a line says beside the line, or work out what goods cost, which reads orders, movements, prices, bills and rates. As source texts most were as large, and
// nothing warned of them. What the platform refuses is 32 KB.
// ⛔ Name no hook here without looking at what makes it large. One that needs it no longer has to go, and with the last one this file goes: that is what fails then.
import { spawnSync } from 'node:child_process';

const LARGE = [
  'erp_bill_reversal_valued',
  'erp_bill_valued',
  'erp_credited_short',
  'erp_credited_short_after_reversal',
  'erp_delivery_line_of_draft',
  'erp_material_issue_line_of_draft',
  'erp_movement_line_of_draft',
  'erp_movement_valued',
  'erp_order_cost_kept',
  'erp_purchase_receipt_line_of_draft',
  'erp_receipt_valued',
  'erp_work_order_material_of_draft',
  'erp_work_order_of_draft',
  'erp_work_order_operation_of_draft',
];

const { status, stdout, stderr } = spawnSync('objectstack', ['lint', '--json', ...process.argv.slice(2)], { encoding: 'utf8', maxBuffer: 1 << 28 });
let issues;
try {
  ({ issues } = JSON.parse(stdout));
} catch {
  console.error(stdout + stderr);
  process.exit(status || 1);
}
const isAbout = (name) => ({ rule, message }) => rule === 'handler-bundle' && message.startsWith(`hook "${name}" `) && message.includes('keep it under 8 KB');
const excepted = LARGE.filter((name) => issues.some(isAbout(name)));
const failing = issues.filter((issue) => issue.severity !== 'suggestion' && !LARGE.some((name) => isAbout(name)(issue)));
for (const { severity, rule, message, path, fix } of failing) console.error(`${severity}: ${message}\n    ${rule} at ${path}${fix ? `\n    ${fix}` : ''}`);
for (const name of LARGE) if (!excepted.includes(name)) console.error(`error: ${name} is under 8 KB. Take it off the list in scripts/lint.mjs.`);
if (failing.length || excepted.length < LARGE.length) process.exit(1);
if (status) {
  console.error(stderr);
  process.exit(status);
}
console.log(`No errors and no warnings, but for ${LARGE.length} large hooks (scripts/lint.mjs). To see the suggestions: pnpm exec objectstack lint`);
