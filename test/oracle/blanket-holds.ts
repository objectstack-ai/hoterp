/** What must hold of blanket orders after every step (docs/stages/07/design.md, part 7B, *For the test kit*), as checks on plain data. */
import { formatDecimal, parseDecimal } from './decimal';
import type { Model } from './model';

export interface BlanketBooks {
  blankets: { id: string; status: string; partner: string; currency: string; lines: { line: number; item: string; agreed: string; taken: string; left: string }[] }[];
  /** The order lines that name a line of a blanket order. `confirmedFor`: whether they named one at their last Confirm. */
  orderLines: {
    order: string; line: number; status: string; partner: string; currency: string; item: string; blanket: { order: string; line: number }; confirmedFor: boolean; takes: string;
    ordered: string; delivered: string; returned: string; toBeReplaced: string;
  }[];
}

export const blanketBooksOf = (model: Model): BlanketBooks => ({
  blankets: model.blanket.orders().map((id) => model.blanket.order(id)!),
  orderLines: model.orders().map((id) => model.order(id)).flatMap(({ id, status, partner, currency, lines }) => lines.flatMap((line) => (!line.blanket ? [] : [{
    order: id, line: line.line, status, partner, currency, item: line.item, blanket: line.blanket, confirmedFor: line.confirmedFor!, takes: line.takes!,
    ordered: line.ordered, delivered: line.delivered, returned: line.returned, toBeReplaced: line.toBeReplaced,
  }]))),
});

/** What does not hold, in words. */
export function brokenBlankets({ blankets, orderLines }: BlanketBooks): string[] {
  const of = (value: string) => parseDecimal(value)!;
  const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);
  const found: string[] = [];
  for (const { id, status, partner, currency, lines } of blankets) {
    for (const { line, item, agreed, taken, left } of lines) {
      const its = orderLines.filter(({ blanket }) => blanket.order === id && blanket.line === line);
      const sum = its.reduce((all, { takes }) => all + of(takes), 0n);
      if (sum !== of(taken)) found.push(`${id}/${line}: ${taken} taken, its order lines take ${formatDecimal(sum)}`);
      const rest = status === 'confirmed' ? notBelowZero(of(agreed) - of(taken)) : 0n;
      if (rest !== of(left)) found.push(`${id}/${line}: ${left} left of ${agreed} with ${taken} taken, ${status}`);
      if (status === 'cancelled' && sum !== 0n) found.push(`${id}/${line}: cancelled with ${taken} taken`);
      for (const one of its) if (one.item !== item || one.partner !== partner || one.currency !== currency) found.push(`${one.order}/${one.line} names ${id}/${line}, which is for something else`);
    }
  }
  for (const { order, line, status, confirmedFor, ...one } of orderLines) {
    const [takes, ordered] = [of(one.takes), of(one.ordered)];
    const says = (what: string) => void found.push(`${order}/${line} takes ${one.takes}: ${what}`);
    if (!confirmedFor || status === 'cancelled') {
      if (takes !== 0n) says(confirmedFor ? 'it is cancelled' : 'nobody confirmed the link');
    } else if (status === 'closed') {
      const net = notBelowZero(of(one.delivered) - of(one.returned));
      if (takes !== net) says(`closed with ${formatDecimal(net)} delivered and not returned`);
    } else if (status === 'confirmed') {
      // As at the last Confirm, or after a reversal since: so never less than what a Confirm now would set, nor more than ordered.
      const least = notBelowZero(ordered - of(one.returned) + of(one.toBeReplaced));
      if (takes < least || takes > ordered) says(`${one.ordered} ordered, and at least ${formatDecimal(least)} by what came back for good`);
    }
  }
  return found;
}
