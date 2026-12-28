#!/usr/bin/env node
// `pnpm lint`: `objectstack lint --strict`, with which every warning fails, but for one warning about the hooks that are named here.
//
// PLATFORM-GAP objectstack-ai/objectstack#45622: the platform warns of a hook whose script is over 8 KB, and one hook cannot be excepted. These are that large because
// they check what the document of a line says beside the line, or work out what goods cost, which reads orders, movements, prices, bills and rates. As source texts most were as large, and
// nothing warned of them. What the platform refuses is 32 KB. Beside each is how many KB it may have, so that none grows unseen.
// ⛔ Name no hook here, and raise no number, without looking at what makes it large. One that needs it no longer has to go, and with the last one this file goes: that is
// what fails then.
import { spawnSync } from 'node:child_process';

const LARGE = {
  erp_bill_reversal_valued: 28,
  erp_bill_valued: 28,
  erp_blanket_purchase_order_line_of_draft: 9,
  erp_blanket_sales_order_line_of_draft: 9,
  erp_credited_short: 28,
  erp_credited_short_after_reversal: 28,
  erp_delivery_line_of_draft: 10,
  erp_material_issue_line_of_draft: 11,
  erp_movement_line_of_draft: 9,
  erp_movement_valued: 22,
  erp_order_cost_kept: 29,
  erp_plain_bill_reversal_valued: 23,
  erp_plain_bill_valued: 23,
  erp_purchase_bill_line_of_draft: 27,
  erp_purchase_bill_of_draft: 19,
  erp_purchase_credit_line_amounts: 17,
  erp_purchase_order_line_from_blanket: 11,
  erp_purchase_order_line_not_outside: 11,
  erp_purchase_order_line_of_draft: 30,
  erp_purchase_order_of_draft: 23,
  erp_purchase_receipt_line_of_draft: 13,
  erp_receipt_valued: 27,
  erp_sales_bill_line_of_draft: 26,
  erp_sales_bill_of_draft: 19,
  erp_sales_credit_line_amounts: 16,
  erp_sales_order_line_from_blanket: 11,
  erp_sales_order_line_of_draft: 21,
  erp_sales_order_of_draft: 25,
  erp_work_order_material_of_draft: 17,
  erp_work_order_of_draft: 17,
  erp_work_order_operation_of_draft: 22,
};

const { status, stdout, stderr } = spawnSync('objectstack', ['lint', '--json', ...process.argv.slice(2)], { encoding: 'utf8', maxBuffer: 1 << 28 });
let issues;
try {
  ({ issues } = JSON.parse(stdout));
} catch {
  console.error(stdout + stderr);
  process.exit(status || 1);
}
const large = Object.entries(LARGE);
const size = ({ message }) => Number(message.match(/the bundle is ([\d.]+) KB/)?.[1]);
const isAbout = (name) => ({ rule, message }) => rule === 'handler-bundle' && message.startsWith(`hook "${name}" `) && message.includes('keep it under 8 KB');
const excepted = large.filter(([name]) => issues.some(isAbout(name)));
const failing = issues.filter((issue) => issue.severity !== 'suggestion' && !large.some(([name, most]) => isAbout(name)(issue) && size(issue) <= most));
for (const { severity, rule, message, path, fix } of failing) console.error(`${severity}: ${message}\n    ${rule} at ${path}${fix ? `\n    ${fix}` : ''}`);
for (const [name] of large) if (!excepted.some(([one]) => one === name)) console.error(`error: ${name} is under 8 KB. Take it off the list in scripts/lint.mjs.`);
if (failing.length || excepted.length < large.length) process.exit(1);
if (status) {
  console.error(stderr);
  process.exit(status);
}
console.log(`No errors and no warnings, but for ${large.length} large hooks (scripts/lint.mjs). To see the suggestions: pnpm exec objectstack lint`);
