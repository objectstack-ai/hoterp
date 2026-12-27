/**
 * Drafts for a part of a piece, such as 2.5, and the buttons that look at them so that nothing is asked for twice: rules 47 and 49 of
 * docs/stages/02/design.md, and 128 of docs/stages/04/design.md. The part of `story.ts` that `halfPieces` adds. Each draft is written just before
 * a button is pressed, and is put right or deleted after it.
 */
import type { MakingStep } from './making-story';
import type { Answer } from './model';
import type { RequestStep, RequestTools } from './request-story';
import type { ForRef, RequestRef } from './stock';
import type { TradeStep } from './trade-story';

type HalfTools = Omit<RequestTools, 'tell'> & { tell: (step: MakingStep | RequestStep | TradeStep) => Answer; /** An active one. */ customer: string; /** With *Make* and *Make What Is Missing*. */ makes: boolean };
interface Wanted { item: string; warehouse: string; for?: ForRef; request?: RequestRef }

export function halfTellers({ model, tell, between, chance, pick, slip, newId, today, items, warehouses, levels, suppliers, customer, makes }: HalfTools): [weight: number, teller: () => void][] {
  const inPieces = (item: string | null) => items.some(({ code, kind, decimals }) => code === item && kind !== 'service' && decimals === 0);
  const canBeMade = (item: string) => makes && model.making.bills().some((id) => model.making.bill(id).item === item && model.making.bill(id).status === 'active');
  /** Less than `most` where that can be, and never whole: some pieces and a half, or one strip of 12.5. */
  const half = (item: string, most: number) => (
    item === 'BOLT' && most > 13 && chance(0.4) ? { quantity: '1', unit: 'strip' } : { quantity: `${between(0, Math.max(1, Math.min(9, Math.floor(most) - 1)))}.5` }
  );

  /** Somebody asks for a part of a piece on a request, or on a purchase order, which is what names a request line. Gives what ends that draft. */
  const writeDraft = (wanted: Wanted, most: number): (() => void) | null => {
    const { item, warehouse, for: link, request } = wanted;
    const line = { item, warehouse, ...(link ? { for: link } : {}) };
    // With its unit: the draft may have been in strips, and a line that is saved without one keeps the unit it had.
    const whole = { quantity: String(between(1, 9)), unit: items.find(({ code }) => code === item)!.unit };
    const putRight = chance(0.5);
    if (!request && chance(0.5)) {
      const id = newId('R');
      const by = link ? 'sales' as const : pick(['employee 1', 'clerk', 'buyer'] as const);
      if (!tell({ do: 'save request', request: { id, lines: [{ ...line, ...half(item, most) }] }, by }).ok) return null;
      return () => {
        if (slip(0.3)) tell({ do: 'submit', request: id, by });
        if (putRight && tell({ do: 'save request', request: { id, lines: [{ line: 1, ...line, ...whole }] }, by }).ok) tell({ do: 'submit', request: id, by });
        else tell({ do: 'delete request', request: id, by });
      };
    }
    const id = newId('P');
    const order = { id, kind: 'purchase' as const, partner: pick(suppliers).code, date: today() };
    const named = { ...line, ...(request ? { request } : {}) };
    if (!tell({ do: 'save order for requests', order: { ...order, lines: [{ ...named, ...half(item, most) }] }, by: 'buyer' }).ok) return null;
    return () => {
      if (slip(0.3)) tell({ do: 'confirm', order: id, by: 'purchasing' });
      if (putRight && tell({ do: 'save order for requests', order: { ...order, lines: [{ line: 1, ...named, ...whole }] }, by: 'buyer' }).ok) tell({ do: 'confirm', order: id, by: 'purchasing' });
      else tell({ do: 'delete order', order: id, by: 'purchasing' });
    };
  };

  /** Rule 47: *Order* on a line of a request. */
  const tellRequested = () => {
    const open = model.requests().map((id) => model.request(id)).filter(({ status }) => status === 'submitted')
      .flatMap(({ id, lines }) => lines.map((line) => ({ id, line }))).filter(({ line }) => inPieces(line.item) && line.warehouse !== null && Number(line.open) > 1);
    if (open.length === 0) return;
    const { id, line } = pick(open);
    const request = { request: id, line: line.line };
    const end = writeDraft({ item: line.item!, warehouse: line.warehouse!, request, ...(line.for ? { for: line.for } : {}) }, Number(line.open));
    tell({ do: 'order requested', lines: [request], as: newId('P'), supplier: pick(suppliers).code, by: 'buyer' });
    end?.();
  };
  /** Rules 47, 49 and 128: the buttons on a reorder level that runs low. */
  const tellLow = () => {
    const known = [...levels, ...model.levels()].filter(({ item }) => inPieces(item)).map(({ item, warehouse }) => ({ item, warehouse }));
    if (known.length === 0) return;
    const level = pick(known);
    const end = writeDraft(level, 9);
    const way = between(1, canBeMade(level.item) ? 3 : 2);
    if (way === 1) tell({ do: 'order low', levels: [level], as: newId('P'), supplier: pick(suppliers).code, by: 'purchasing' });
    else if (way === 2) tell({ do: 'request low', levels: [level], as: newId('R'), by: 'clerk' });
    else tell({ do: 'make low', levels: [level], as: newId('W'), by: 'production' });
    end?.();
  };
  /** The lines of confirmed sales orders for which goods are missing, or come already. */
  const shortLines = () => model.orders().map((id) => model.order(id)).filter(({ kind, status }) => kind === 'sales' && status === 'confirmed')
      .flatMap(({ id, lines }) => lines.map((line) => ({ id, line }))).filter(({ line }) => inPieces(line.item) && Number(line.open) - Number(line.reserved) > 1);
  /** Rules 49 and 128: what is missing on a sales order. One is written where no order lacks anything. */
  const tellMissing = () => {
    if (shortLines().length === 0) {
      const id = newId('S');
      const line = { item: pick(items.filter(({ code }) => inPieces(code))).code, quantity: String(between(5, 40)), warehouse: pick(warehouses), price: '9' };
      if (tell({ do: 'save order', order: { id, kind: 'sales', partner: customer, date: today(), lines: [line] }, by: 'sales' }).ok) tell({ do: 'confirm', order: id, by: 'sales' });
    }
    const short = shortLines();
    if (short.length === 0) return;
    const { id, line } = pick(short);
    const end = writeDraft({ item: line.item, warehouse: line.warehouse!, for: { order: id, line: line.line } }, Number(line.open) - Number(line.reserved));
    if (canBeMade(line.item) && chance(0.5)) tell({ do: 'make missing', order: id, as: newId('W'), by: 'production' });
    else tell({ do: 'request missing', order: id, as: newId('R'), by: 'sales' });
    end?.();
  };
  return [[5, tellRequested], [4, tellLow], [8, tellMissing]];
}
