import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
/**
 * SCAFFOLD, never pushed: until Confirm and Post are functions, their texts carry the built functions of src/logic/money/.
 */
const require = createRequire(import.meta.url);
const root = process.cwd();
const { buildSync } = require(root + '/node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild');
const built = (file: string) => {
  const { outputFiles } = buildSync({ entryPoints: [`${root}/src/logic/money/${file}.ts`], bundle: true, write: false, format: 'iife', globalName: 'own', target: 'es2022', platform: 'neutral', minifySyntax: false });
  return (outputFiles[0].text as string).replace(/^\s*\/\/.*$/gm, '') + '\nreturn own;';
};
void readFileSync;
const inPlace = (file: string, call: string) => `
  {
    const own = (() => { ${built(file)} })();
    ${call}
  }`;
export const CREDIT_AT_CONFIRM = inPlace('credit', 'Object.assign(onOrder, await own.creditAtConfirm(ctx, order, confirmed, onOrder.confirmed_total_with_tax, today));');
export const HOLD_AT_DELIVERY = inPlace('hold', "if (!isReturn) await own.refuseDeliveryOnHold(ctx, ctx.record[DOC.number], [...new Set(checked.map(({ line }) => orders.get(named.get(line.order_line)[DOC.order_field])))]);");
export const HOLD_AT_ISSUE = inPlace('hold', 'await own.refuseIssueOnHold(ctx, movement);');
export const HOLD_AT_SHARING_OUT = inPlace('hold', 'const over = await own.passedOver(ctx, lines.map((line) => line.sales_order)); lines = lines.filter((line) => !over.has(line.sales_order));');
