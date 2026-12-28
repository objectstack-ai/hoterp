import { describe, expect, it } from 'vitest';
import { readTogether } from '../../../src/logic/stock/low-levels';

/** Reads that answer with the next of these each time, and the last one for good. */
const next = (...answers: string[]) => {
  let at = 0;
  return async () => answers[Math.min(at++, answers.length - 1)];
};
const same = (one: string, other: string) => one === other;

describe('What drafts ask for and what is on its way, read as if at once', () => {
  it('is read once when no draft changes', async () => {
    expect(await readTogether(next('drafts', 'drafts'), next('stock', 'later stock'), same)).toEqual(['drafts', 'stock']);
  });

  it('is answered from the same moment when a draft changes in between, never the later drafts with the earlier stock', async () => {
    expect(await readTogether(next('drafts', 'later drafts'), next('stock', 'later stock'), same)).toEqual(['later drafts', 'later stock']);
  });

  it('is read five times at most', async () => {
    expect(await readTogether(next('1', '2', '3', '4', '5', '6', '7'), next('a', 'b', 'c', 'd', 'e', 'f', 'g'), same)).toEqual(['5', 'e']);
  });
});
