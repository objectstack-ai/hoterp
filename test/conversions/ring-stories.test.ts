import { costs } from '../costs/story-acts';
import { tellStories } from '../movements/storyteller';
import { ringStory } from '../oracle/story';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { random } from '../quality/blocking';
import { reverse } from '../reverse/reversing';
import { conversionCosts, convertingActs, withConversions } from './story-acts';

const tell = (title: string, told: typeof ringStory, seeds: number[]) => tellStories(title, {
  told,
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...convertingActs },
  trade: withConversions(trade()),
  costs: conversionCosts(costs()),
  seeds,
});

tell('Items that are converted into each other on one day agree with the second calculation', ringStory, [1, 2, 3, 4, 5, 6]);

/** Goods go round, what they were made of leaves on a day before, and later one of the conversions is reversed. The job may run after each of these. */
const emptiedStory: typeof ringStory = ({ seed, today }) => {
  const next = random(seed);
  const upTo = (most: number) => 1 + Math.floor(next() * most);
  const day = (back: number) => new Date(Date.parse(today) - back * 86_400_000).toISOString().slice(0, 10);
  const steps: ReturnType<typeof ringStory> = [];
  const by = 'manager';
  const move = (id: string, back: number, item: string, quantity: number, unitCost?: string) => steps.push(
    { do: 'save', by, movement: { id, date: day(back), ...(unitCost ? { type: 'receipt', reason: 'purchase', to: 'WH1' } : { type: 'issue', reason: 'own use', from: 'WH1' }), lines: [{ item, quantity: String(quantity), ...(unitCost && { unitCost }) }] } },
    { do: 'post', by, movement: id },
  );
  const convert = (id: string, out: [string, number], ...into: [string, number][]) => steps.push(
    { do: 'save conversion', by, conversion: { id, date: day(2), warehouse: 'WH1', shareBy: 'typed shares', lines: [{ side: 'out', item: out[0], quantity: String(out[1]) }, ...into.map(([item, quantity]) => ({ side: 'in' as const, item, quantity: String(quantity), share: upTo(3) }))] } },
    { do: 'post conversion', by, conversion: id },
  );
  const mayValue = () => { if (next() < 0.7) steps.push({ do: 'value' }); };
  const price = () => (upTo(90) / 100).toFixed(2);

  const [first, more, there, further] = [upTo(9), upTo(6), upTo(20), upTo(9)];
  move('M1', 3, 'PNT1', first, price());
  // Something is there beside what goes round, of one item or the other.
  const beside = next() < 0.5 ? 'PNT1' : 'BOLT';
  move('M2', 2, beside, more, price());
  const bolts = there + (beside === 'BOLT' ? more : 0);
  convert('V1', ['PNT1', first + (beside === 'PNT1' ? more : 0)], ['BOLT', there]);
  convert('V2', ['BOLT', bolts], ['LAMP', further]);
  // As many come back as leave on the day before the ring, so nothing of it is left.
  convert('V3', ['LAMP', further], ['PNT1', first]);
  mayValue();
  move('M3', 3, 'PNT1', first);
  mayValue();
  // Without goods from elsewhere no reversal would find enough.
  const again = (['V1', 'V2', 'V3'] as const)[upTo(3) - 1];
  const [gone, many] = again === 'V1' ? ['BOLT', there] as const : again === 'V2' ? ['LAMP', further] as const : ['PNT1', first] as const;
  move('M4', 1, gone, many + upTo(3) - 1, price());
  mayValue();
  steps.push({ do: 'reverse conversion', by, conversion: again, as: 'V4', date: day(upTo(2) - 1) });
  mayValue();
  return steps;
};
tell('A ring of which nothing was left, and one of its conversions is reversed later: the same in the second calculation', emptiedStory, [1, 4, 10]);
