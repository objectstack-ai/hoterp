import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { asEntered, type Ctx, type Saves } from '../context.js';
import { inDecimals, whole } from '../quantities.js';
import { compare } from '../records.js';
import { deleteEach } from '../write-each.js';
import { barcodeOf } from './barcode.js';
import { notLowest } from './shelves.js';

/** A shelf as it is saved: rules 381 and 382 of docs/stages/07/design.md, and *Built from metadata* there. */

type Shelf = AppRecord<'erp_shelf'>;
const LEVELS = 5;
/** As many as one save may write, until objectstack-ai/objectstack#44290. */
const MOST = 1000;

/**
 * What one shelf adds to the places under it: its walk number in six digits, 999999 without one, each UTF-16 code unit of its code as five digits, and `00000`. Of digits only, because databases differ in how they sort
 * spaces, hyphens and letters. No code unit is zero, so of two codes the shorter one comes first, and no shelf's place begins with that of another that it does not stand in.
 */
export const placePart = ({ walk_number, code }: Pick<Shelf, 'walk_number' | 'code'>): string =>
  String(walk_number ?? 999_999).padStart(6, '0') + [...Array(code!.length).keys()].map((i) => String(code!.charCodeAt(i)).padStart(5, '0')).join('') + '00000';

/** ' / ' is between the levels of a path, and a code holds no space. */
const levelsOf = (path: string | null | undefined) => (path ? path.split(' / ').length : 0);
const refuse = (reason: string, shelf: string, more: Record<string, string> = {}): never => { throw { code: 'SHELF_NOT_POSSIBLE', reason, params: { shelf, ...more } }; };

/** Whoever puts a shelf under another writes that other one first, on condition that it is not used, and as it was read: nobody moves it meanwhile. */
const takeAbove = async (ctx: Ctx, shelf: Shelf): Promise<Shelf> => {
  const Shelves = ctx.api.object('erp_shelf');
  for (let tries = 1; ; tries++) {
    const above = await Shelves.findOne({ where: { id: shelf.stands_in! } });
    if (!above) return refuse('gone', '');
    if (above.warehouse !== shelf.warehouse) refuse('elsewhere', above.code!);
    if (above.used) refuse('used', above.code!);
    if ((await Shelves.update({ place: above.place }, { multi: true, where: { id: above.id, used: { $ne: true }, place: above.place } })) === 1) return above;
    if (tries === 20) throw { code: 'DOCUMENT_BUSY', params: { document: above.code! } };
  }
};

/** Rule 381: a warehouse has shelves while one of its shelves is active. It is kept on the warehouse, because views, buttons and prints ask it. */
const keepHasShelves = async (ctx: Ctx, warehouse: string, active: boolean, id?: string) => {
  const Warehouses = ctx.api.object('erp_warehouse');
  if (active) await Warehouses.update({ has_shelves: true }, { multi: true, where: { id: warehouse, has_shelves: { $ne: true } } });
  // Written first, so that of two who make the last two inactive the second sees what the first did.
  else if (await Warehouses.update({ has_shelves: true }, { multi: true, where: { id: warehouse, has_shelves: true } }))
    if (!(await ctx.api.object('erp_shelf').findOne({ where: { warehouse, active: true, ...(id ? { id: { $ne: id } } : {}) }, fields: ['id'] })))
      await Warehouses.update({ has_shelves: false }, { multi: true, where: { id: warehouse } });
};

/** Rule 381: one with stock, or with an active one under it, stays active. */
const refuseInactive = async (ctx: Ctx, { id, code }: Shelf) => {
  const balance = await ctx.api.object('erp_stock_balance').findOne({ where: { shelf: id, on_hand: { $gt: 0 } } });
  if (balance) {
    const item = (await ctx.api.object('erp_item').findOne({ where: { id: balance.item } }))!;
    refuse('holds_stock', code!, { item: item.code!, on_hand: inDecimals(whole(balance.on_hand), Number(item.decimals)) });
  }
  const under = await ctx.api.object('erp_shelf').findOne({ where: { stands_in: id, active: true }, fields: ['id', 'code'] });
  if (under) refuse('has_active', code!, { other: under.code! });
};

export const shelfSaved = async (ctx: HookContext<'erp_shelf', Exclude<Saves, 'beforeDelete'>>): Promise<void> => {
  const Shelves = ctx.api.object('erp_shelf');
  const before = ctx.previous;
  if (typeof ctx.input.code === 'string') ctx.input.code = ctx.input.code.trim().toUpperCase();
  const shelf = { ...before, ...ctx.input } as Shelf;
  if (!shelf.warehouse || !shelf.code || typeof shelf.code !== 'string') return; // the platform asks for them
  const { code } = shelf;
  if (/\s/.test(code)) refuse('space', code);
  if (before && before.warehouse !== shelf.warehouse) refuse('warehouse_stays', code);
  const active = shelf.active !== false;
  if (before && before.active !== false && !active) await refuseInactive(ctx, before);
  if (shelf.stands_in && shelf.stands_in === before?.id) refuse('inside_itself', code);
  const above = shelf.stands_in ? await takeAbove(ctx, shelf) : null;
  if (above && before && above.place!.startsWith(before.place!)) refuse('inside_itself', code);
  if (above && active && above.active === false) refuse('inactive_above', code, { other: above.code! });
  if (above && levelsOf(above.path) >= LEVELS) refuse('deep', code);

  const place = (above?.place ?? '') + placePart(shelf);
  const path = (above ? above.path + ' / ' : '') + code;
  const warehouse = await ctx.api.object('erp_warehouse').findOne({ where: { id: shelf.warehouse }, fields: ['id', 'code'] });
  if (!warehouse) return; // the platform refuses a shelf of a warehouse that does not exist
  Object.assign(ctx.input, { place, path, full_code: warehouse.code + ' ' + code });
  if (before?.code !== code) ctx.input.barcode = barcodeOf(code);
  if (!before || (before.active !== false) !== active) await keepHasShelves(ctx, shelf.warehouse, active, before?.id);
  if (!before || (before.place === place && before.path === path)) return;

  // All under it, in the order of their ids.
  const under = (await Shelves.find({ where: { warehouse: shelf.warehouse, place: { $startsWith: before.place! } }, fields: ['id', 'place', 'path'], limit: MOST + 2 })).filter(({ id }) => id !== before.id);
  if (under.length > MOST) refuse('too_many', code);
  const deeper = levelsOf(path) - levelsOf(before.path);
  if (under.some((one) => levelsOf(one.path) + deeper > LEVELS)) refuse('deep', code);
  for (const one of under.sort((a, b) => compare(a.id, b.id))) {
    const values = { place: place + one.place!.slice(before.place!.length), path: path + one.path!.slice(before.path!.length) };
    if ((await Shelves.update(values, { multi: true, where: { id: one.id, place: one.place } })) !== 1) throw { code: 'DOCUMENT_BUSY', params: { document: code } };
  }
};

/** Rule 25a of docs/stages/01/design.md: one that comes back from the recycle bin is refused as if it were entered now, and then stands where its code and the one that it stands in put it now. */
export const shelfRefused = (ctx: HookContext<'erp_shelf', 'beforeRestore'>): Promise<void> => shelfSaved(asEntered(ctx));
export const shelfRestored = async (ctx: HookContext<'erp_shelf', 'afterRestore'>): Promise<void> => {
  const entered = asEntered({ ...ctx, input: ctx.result } as never);
  await shelfSaved(entered);
  const { place, path, full_code } = entered.input;
  await ctx.api.object('erp_shelf').update({ place, path, full_code }, { multi: true, where: { id: ctx.result.id } });
};

/**
 * Rule 381: one that was used is never deleted, and the platform refuses one that a document or a shelf under it names. A posting that was refused can leave balance rows at zero, which go with it.
 * It is written first, on condition that it is not used: a posting beside this waits, and then finds it gone.
 */
export const shelfDeleted = async (ctx: HookContext<'erp_shelf', 'beforeDelete'>): Promise<void> => {
  const { id, code, warehouse, place } = ctx.previous!;
  const taken = await ctx.api.object('erp_shelf').update({ place }, { multi: true, where: { id, used: { $ne: true } } });
  if (taken !== 1) refuse('was_used', code!);
  const [above] = await notLowest(ctx, [id]);
  if (above) refuse('has_shelves', code!);
  await deleteEach(ctx, 'erp_stock_balance', { shelf: id, on_hand: 0 });
  await keepHasShelves(ctx, warehouse!, false, id);
};

/** *Built from metadata*: a new code of a warehouse writes the full code of its shelves, in the order of their ids. */
export const warehouseRecoded = async (ctx: HookContext<'erp_warehouse', 'beforeUpdate'>): Promise<void> => {
  const { id, code: was } = ctx.previous!;
  const code = typeof ctx.input.code === 'string' ? ctx.input.code.trim().toUpperCase() : was;
  if (!code || code === was) return;
  const Shelves = ctx.api.object('erp_shelf');
  const shelves = await Shelves.find({ where: { warehouse: id }, fields: ['id', 'code'], limit: MOST + 1 });
  if (shelves.length > MOST) throw { code: 'WAREHOUSE_CODE_ON_SHELVES', params: { warehouse: was! } };
  for (const one of shelves.sort((a, b) => compare(a.id, b.id))) await Shelves.update({ full_code: code + ' ' + one.code }, { multi: true, where: { id: one.id } });
};
