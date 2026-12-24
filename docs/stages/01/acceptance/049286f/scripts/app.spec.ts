import { test } from '@playwright/test';
import { existsSync, writeFileSync } from 'node:fs';
import { runStockroom } from '../movements/stockroom';
test('hold', async () => {
  test.setTimeout(10_800_000);
  const room = await runStockroom();
  const mk = (o: string, v: any) => room.create('masterData', o, v);
  const items: any = {};
  for (const [code, name, barcode] of [['SCR-4X30', 'Screw 4x30', '4012345000030'], ['HNG-60', 'Hinge 60 mm', undefined], ['STL-BAR', 'Bar Stool', undefined]] as const)
    items[code] = (await mk('erp_item', { code, name, base_unit: 'H87', decimals: 0, ...(barcode ? { barcode } : {}) })).id;
  await mk('erp_item_unit', { item: items['SCR-4X30'], unit: 'XBX', base_units_per_unit: 250, barcode: '4012345000900' });
  await mk('erp_item_unit', { item: items['HNG-60'], unit: 'XBX', base_units_per_unit: 20, barcode: '4012345000917' });
  const users = Object.fromEntries(Object.entries(room.users).map(([k, u]: any) => [k, { email: u.email, password: u.password, token: u.token }]));
  writeFileSync('/tmp/acc/app.json', JSON.stringify({ origin: room.app.origin, db: room.app.database.url ?? (room.app.database as any).name, users, items: { ...room.company.items, ...items }, warehouses: room.company.warehouses, owner: { email: room.app.owner.email, password: room.app.owner.password } }, null, 1));
  while (!existsSync('/tmp/acc/stop')) await new Promise((r) => setTimeout(r, 1000));
  writeFileSync('/tmp/acc/server.log', room.app.serverLog());
  await room.close();
});
