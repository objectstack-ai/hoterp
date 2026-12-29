import { expect, it } from 'vitest';
import { newestFirst } from '../../../src/logic/money/newest-bill';

// By itself, because the lines are often read in an order that hides a missing part of it.
it('the newest bill line is that of the latest date, then of the highest number, then the last one (rule 58)', () => {
  const line = (bill_date: string, bill_number: string, line_number: number) => ({ bill: { bill_date, bill_number }, line: { line_number } });
  const newest = [line('2026-03-02', 'SB-1', 1), line('2026-03-01', 'SB-3', 1), line('2026-03-01', 'SB-2', 2), line('2026-03-01', 'SB-2', 1)];
  expect([...newest].reverse().sort(newestFirst)).toEqual(newest);
  expect([newest[2], newest[0], newest[3], newest[1]].sort(newestFirst)).toEqual(newest);
});
