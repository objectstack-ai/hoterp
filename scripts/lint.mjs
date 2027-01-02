// `pnpm lint`: the platform's lint, where a warning fails too. Of two rules it takes the findings below as looked at, because the platform has no way to say so.
// PLATFORM-GAP objectstack-ai/objectstack#47065: when a finding can be marked as looked at, this script goes and `package.json` calls `objectstack lint --strict` again.
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, openSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RULE = 'security-action-handler-reads-hidden-field';
/** A permission set hides a field whose link its holders could not open, and a button they may press reads it as the system. What the button answers of it, looked at by a person. ⛔ Only with that reason, and for the sets it was looked at for: another one may get to read what these do not. */
const LOOKED_AT = {
  'erp_hold_goods erp_stock_balance.last_stocktake': [['erp_fetches_materials', 'erp_inspector', 'erp_quality_manager'], 'the posting routine reads and keeps it; the answer names no count, because goods that are held do not move'],
  'erp_inspect_goods erp_stock_balance.last_stocktake': [['erp_inspector', 'erp_quality_manager'], 'the same'],
  'erp_send_outside_work erp_work_order_operation.supplier': [['erp_fetches_materials'], 'whom the pieces go to is told by name, which the operation shows them too: supplier_name'],
  'erp_report_operation erp_work_order_operation.supplier': [['erp_shop_floor'], 'the same, where a receipt reports it'],
  'erp_accept_inspections erp_inspection.ledger_row': [['erp_inspector', 'erp_quality_manager'], 'written and never answered'],
  'erp_finish_inspection erp_inspection.ledger_row': [['erp_inspector', 'erp_quality_manager'], 'the same'],
  'erp_held_goods_take_back erp_hold_decision.ledger_row': [['erp_quality_manager'], 'the same'],
  'erp_post_cost_entry erp_cost_entry.purchase_bill_line': [['erp_stock_manager'], 'whoever may not read it writes only entries that set a cost, and those name no bill'],
};

const REACH = 'object-unreachable-from-navigation';
/** An object with one row, which only a tile shows. A list of it in the menu would say nothing more. */
const SHOWN_BY_A_TILE = { erp_stock_open: '*Stock Not Closed for Long* on Home', erp_accounts_open: '*Accounts Not Closed for Long* on the overview of Accounts' };

const folder = mkdtempSync(join(tmpdir(), 'lint-'));
const file = join(folder, 'found.json');
// To a file: what a pipe holds is cut off when the command ends.
const { status } = spawnSync('objectstack', ['lint', '--strict', '--json'], { stdio: ['ignore', openSync(file, 'w'), 'inherit'], shell: process.platform === 'win32' });
const text = readFileSync(file, 'utf8');
rmSync(folder, { recursive: true });
let issues;
try {
  ({ issues } = JSON.parse(text));
  if (!issues) throw new Error('no findings'); // the configuration did not load, and the text says why
} catch {
  console.error(text || `objectstack lint ended with ${status} and said nothing`);
  process.exit(1);
}
const seen = new Set();
const isLookedAt = ({ rule, message }) => {
  const [, object] = (rule === REACH && /^object "(\w+)"/.exec(message)) || [];
  if (Object.hasOwn(SHOWN_BY_A_TILE, object)) return seen.add(object);
  const [, action, field, set] = (rule === RULE && /^action "(\w+)" .* names '([\w.]+)', which permission set "(\w+)" hides/.exec(message)) || [];
  const key = `${action} ${field}`;
  if (!Object.hasOwn(LOOKED_AT, key) || !LOOKED_AT[key][0].includes(set)) return false;
  return seen.add(`${key} ${set}`);
};
const failing = issues.filter((one) => one.severity !== 'suggestion' && !isLookedAt(one));
for (const { severity, rule, path, message, fix } of failing) console.error(`${severity}: ${message}\n  rule: ${rule} at ${path}${fix ? `\n  fix: ${fix}` : ''}`);
const gone = [...Object.entries(LOOKED_AT).flatMap(([key, [sets]]) => sets.map((set) => `${key} ${set}`)), ...Object.keys(SHOWN_BY_A_TILE)].filter((key) => !seen.has(key));
if (gone.length) console.error(`Lint does not find these any more. Take them out of scripts/lint.mjs: ${gone.join(', ')}`);
if (failing.length || gone.length) process.exit(1);
// The command fails for what is listed here too, and for nothing else that it does not say.
if (status && !seen.size) process.exit(status);
console.log(`lint: nothing to do (${seen.size} findings looked at before, ${issues.filter(({ severity }) => severity === 'suggestion').length} suggestions, which objectstack lint lists)`);
