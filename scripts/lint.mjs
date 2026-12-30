// `pnpm lint`: the platform's lint, where a warning fails too. Of one rule it takes the findings below as looked at, because the platform has no way to say so.
// PLATFORM-GAP objectstack-ai/objectstack#47065: when a finding can be marked as looked at, this script goes and `package.json` calls `objectstack lint --strict` again.
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, openSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RULE = 'security-action-handler-reads-hidden-field';
/** A permission set hides a field whose link its holders could not open, and a button they may press reads it as the system. What the button answers of it, looked at by a person. ⛔ Only with that reason. */
const LOOKED_AT = {
  'erp_hold_goods erp_stock_balance.last_stocktake': 'the posting routine reads and keeps it; the answer names no count, because goods that are held do not move',
  'erp_inspect_goods erp_stock_balance.last_stocktake': 'the same',
  'erp_send_outside_work erp_work_order_operation.supplier': 'whom the pieces go to is told by name, which the operation shows them too: supplier_name',
  'erp_report_operation erp_work_order_operation.supplier': 'the same, where a receipt reports it',
  'erp_accept_inspections erp_inspection.ledger_row': 'written and never answered',
  'erp_finish_inspection erp_inspection.ledger_row': 'the same',
  'erp_held_goods_take_back erp_hold_decision.ledger_row': 'the same',
  'erp_post_cost_entry erp_cost_entry.purchase_bill_line': 'whoever may not read it writes only entries that set a cost, and those name no bill',
};

const folder = mkdtempSync(join(tmpdir(), 'lint-'));
const file = join(folder, 'found.json');
// To a file: what a pipe holds is cut off when the command ends.
const { status } = spawnSync('objectstack', ['lint', '--strict', '--json'], { stdio: ['ignore', openSync(file, 'w'), 'inherit'], shell: process.platform === 'win32' });
const text = readFileSync(file, 'utf8');
rmSync(folder, { recursive: true });
let issues;
try {
  ({ issues } = JSON.parse(text));
} catch {
  console.error(text || `objectstack lint ended with ${status} and said nothing`);
  process.exit(1);
}
const seen = new Set();
const isLookedAt = ({ rule, message }) => {
  const [, action, field] = (rule === RULE && /^action "(\w+)" .* names '([\w.]+)'/.exec(message)) || [];
  const key = `${action} ${field}`;
  if (!Object.hasOwn(LOOKED_AT, key)) return false;
  seen.add(key);
  return true;
};
const failing = issues.filter((one) => one.severity !== 'suggestion' && !isLookedAt(one));
for (const { severity, rule, path, message, fix } of failing) console.error(`${severity}: ${message}\n  rule: ${rule} at ${path}${fix ? `\n  fix: ${fix}` : ''}`);
const gone = Object.keys(LOOKED_AT).filter((key) => !seen.has(key));
if (gone.length) console.error(`Lint does not find these any more. Take them out of scripts/lint.mjs: ${gone.join(', ')}`);
if (failing.length || gone.length) process.exit(1);
// The command fails for what is listed here too, and for nothing else that it does not say.
if (status && !seen.size) process.exit(status);
console.log(`lint: nothing to do (${seen.size} findings looked at before, ${issues.filter(({ severity }) => severity === 'suggestion').length} suggestions, which objectstack lint lists)`);
