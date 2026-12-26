import { expect } from 'vitest';
import { runStockroom } from '../movements/stockroom';
import { inDays } from './twenty-buyers';

/**
 * A company with four screws that go into very many parts, and products that are made of these. Every part and product has an open suggestion to make 10. Written past the app, like
 * test/fixtures/volume.ts. `plan(n)` presses *Plan* on a screw, holds its answer against what the parts take, and says how long it took in milliseconds.
 */
export const runCommonScrews = async (parts: number, products: number) => {
  const room = await runStockroom();
  const { query } = room.app.database;
  const [{ id }] = await room.rows('erp_settings');
  expect(await room.call('masterData', 'PATCH', `/data/erp_settings/${id}`, { main_warehouse: room.idOf('MAIN') })).toMatchObject({ ok: true });
  const by = 'id, organization_id, created_by, updated_by';
  const one = `(select organization_id, keeper, id as main from erp_warehouse where code = 'MAIN') w`;
  const stamp = 'organization_id, keeper, keeper';
  const item = (name: string, count: number, getting: string) => query(`
    insert into erp_item (${by}, code, name, base_unit, decimals, batch_tracked, active, planned_by, get_it_by, days_to_get_it, days_together)
    select '${name}-' || i, ${stamp}, upper('${name}') || i, '${name} ' || i, 'H87', 0, false, true, 'need', '${getting}', 2, 0 from generate_series(1, ${count}) i, ${one}`);
  await item('screw', 4, 'buying');
  await item('part', parts, 'making');
  await item('product', products, 'making');
  // A part takes 1, 2, 3 and 4 of the four screws, and a product one each of four parts.
  for (const [name, count, material] of [['part', parts, `'screw-' || n`], ['product', products, `'part-' || (i * 3 + n * 500) % ${parts} + 1`]] as const) {
    await query(`
      insert into erp_bill_of_materials (${by}, item, item_code, version, status, active_key, makes, base_unit, last_line_number)
      select '${name}-bill' || i, ${stamp}, '${name}-' || i, upper('${name}') || i, 1, 'active', '${name}-' || i, 1, 'H87', 4 from generate_series(1, ${count}) i, ${one}`);
    await query(`
      insert into erp_bill_of_materials_line (${by}, bill, line_number, item, quantity, unit, base_units_per_unit, base_quantity, waste_percent, how_taken)
      select '${name}-line' || i || '-' || n, ${stamp}, '${name}-bill' || i, n, ${material}, ${name === 'part' ? 'n' : '1'}, 'H87', 1, ${name === 'part' ? 'n' : '1'}, 0, 'when_reported'
      from generate_series(1, ${count}) i, generate_series(1, 4) n, ${one}`);
    await query(`
      insert into erp_suggestion (${by}, item, item_code, warehouse, base_unit, kind, quantity, needed_on, start_on, urgency, minimum_only, opened_by_minimum, status)
      select '${name}-suggestion' || i, ${stamp}, '${name}-' || i, upper('${name}') || i, main, 'H87', 'make', 10, current_date + 32 + i % 50, current_date + 30 + i % 50, 0, false, false, 'open'
      from generate_series(1, ${count}) i, ${one}`);
  }
  await query('analyze');
  const [buyer] = await room.app.users(1, 'erp_purchasing');
  const plan = async (screw: number) => {
    const began = performance.now();
    const answer = await room.call(buyer, 'POST', `/actions/erp_item/erp_plan_of_item/screw-${screw}`, { params: {} });
    const took = Math.round(performance.now() - began);
    console.log(`Plan of SCREW${screw}, which goes into ${parts} parts: ${took} ms`);
    expect(answer, answer.message).toMatchObject({ ok: true });
    const { rows, more } = answer.data.result ?? answer.data;
    // The stock, of which there is none, and one row for each part. 500 are shown.
    expect([rows.length, more]).toEqual([500, String(1 + parts - 500)]);
    expect(rows[0]).toMatchObject({ document: 'In stock', balance: 0 });
    expect(rows[1]).toMatchObject({ day: inDays(30), document: 'Suggested PART100', needed: 10 * screw, balance: -10 * screw });
    expect(rows[499]).toMatchObject({ needed: 10 * screw, balance: -499 * 10 * screw });
    return took;
  };
  return { close: () => room.close(), plan };
};
