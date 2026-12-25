import { defineJob } from '@objectstack/spec';
import { TO_BILL } from '../money/to-bill.js';
import { QUANTITIES } from '../posting/quantities.js';

/**
 * What moved before there were bills is *to bill* like everything after it (*Upgrading* in docs/stages/03/design.md), but nobody has written that on its line: the platform adds the new column empty. This job finds
 * those lines after an upgrade and works it out. Everything that moves goods or bills them writes it itself, so from the second run on it finds nothing and only asks.
 *
 * It takes no locks, and needs none. It writes a line on condition that it is still empty: whoever moves or bills the goods meanwhile has written the newer quantity, and that stays. So it is right too on a version of the
 * platform that gives a job no transaction (objectstack-ai/objectstack#44521), and when several servers run it at once.
 */
export const FillInToBill = defineJob({
  name: 'erp_fill_in_to_bill',
  label: 'Fill In What Is to Bill',
  description: 'After an upgrade: works out what is to bill of goods that moved before there were bills.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000,
  body: {
    language: 'js',
    source: `${QUANTITIES}${TO_BILL}
      const started = Date.now();
      /** Goes through the empty lines by id. valuesFor answers what to write to each line of a page. */
      const fillIn = async (object, where, valuesFor) => {
        const Line = ctx.api.object(object);
        for (let last = ''; ;) {
          const lines = await Line.find({ where: { ...where, to_bill_quantity: null, id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
          const written = await valuesFor(lines);
          for (const line of lines) {
            if (Date.now() - started > 480_000) return; // the next run goes on from here
            await Line.update({ billed_quantity: line.billed_quantity ?? 0, ...written(line) }, { multi: true, where: { id: line.id, to_bill_quantity: null } });
          }
          if (lines.length < 1000) return;
          last = lines[lines.length - 1].id;
        }
      };
      for (const object of ['erp_sales_order_line', 'erp_purchase_order_line']) await fillIn(object, { delivered_quantity: { $gt: 0 } }, async () => toBillOn);
      for (const [reason, party] of [['sale', 'customer'], ['purchase', 'supplier']])
        await fillIn('erp_stock_movement_line', { stock_movement: { status: 'posted', reason, [party]: { $ne: null } } }, async (lines) => {
          const movements = new Map();
          const ids = [...new Set(lines.map((line) => line.stock_movement))];
          for (let i = 0; i < ids.length; i += 100)
            for (const movement of await ctx.api.object('erp_stock_movement').find({ where: { id: { $in: ids.slice(i, i + 100) } }, limit: 100 })) movements.set(movement.id, movement);
          return (line) => plainToBill(line, movements.get(line.stock_movement));
        });
    `,
    capabilities: ['api.read', 'api.write'],
  },
});
