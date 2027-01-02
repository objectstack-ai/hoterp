import { expect, it } from 'vitest';
import { inCircles } from '../../src/logic/costs/order-levels';

/** Rule 133 of docs/stages/04/design.md: what is made comes after what it is made from, and items that are made from each other come together. */
const from = (made: Record<string, string[]>) => new Map(Object.entries(made).map(([item, materials]) => [item, new Set(materials)]));
const sorted = (circles: string[][]) => circles.map((items) => [...items].sort().join(' '));

it('puts each circle after those that it is made from', () => {
  // DESK and TOP are made from each other, over PANEL. SCREW is made from itself. WOOD is bought.
  expect(sorted(inCircles(from({ BENCH: ['DESK', 'SCREW'], DESK: ['TOP', 'LEG'], TOP: ['PANEL'], PANEL: ['DESK', 'WOOD'], LEG: ['WOOD'], SCREW: ['SCREW'] })))).toEqual(['LEG', 'DESK PANEL TOP', 'SCREW', 'BENCH']);
  // Two circles that share an item are one, whichever way they are found.
  expect(sorted(inCircles(from({ A: ['B', 'D'], B: ['C'], C: ['A'], D: ['E'], E: ['A'], F: ['E'] })))).toEqual(['A B C D E', 'F']);
});

it('takes a chain of 50,000 items, each made from the next, and a circle of as many', () => {
  const items = Array.from({ length: 50_000 }, (_, i) => `I${i}`);
  const chain = new Map(items.map((item, i) => [item, new Set(items.slice(i + 1, i + 2))]));
  expect(inCircles(chain).map(([item]) => item)).toEqual([...items].reverse());
  chain.set(items.at(-1)!, new Set([items[0]!]));
  expect(inCircles(chain).map((circle) => circle.length)).toEqual([50_000]);
});
