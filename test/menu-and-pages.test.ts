import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import release from '../package.json';
import app from '../src/apps/main.app';
import * as objects from '../src/objects';

type Node = Record<string, unknown>;
const isNode = (value: unknown): value is Node => !!value && typeof value === 'object' && !Array.isArray(value);
const all = (value: unknown): Node[] => (Array.isArray(value) ? value.flatMap(all) : isNode(value) ? [value, ...Object.values(value).flatMap(all)] : []);

/** The menu opens lists that collect lines of many documents, such as *To Deliver*. A list has no record to look at, so what asks for one hides the button there. */
it('A list of the menu offers to add no line of a document', () => {
  const lines = Object.values(objects as Node).filter(isNode).filter(({ fields }) => isNode(fields) && Object.values(fields).some((field) => isNode(field) && field.type === 'master_detail'));
  const listed = lines.filter(({ name }) => all(app.areas).some((entry) => entry.objectName === name));
  expect(listed.map(({ name }) => name)).toEqual(expect.arrayContaining(['erp_cost_entry_line', 'erp_purchase_bill_line', 'erp_stock_movement_line', 'erp_sales_order_line']));
  expect(listed.filter(({ userActions }) => !JSON.stringify(userActions ?? {}).includes('record.id != null')).map(({ name }) => name)).toEqual([]);
});

it('*Source Code* leads to the tag of the version that is running', () => {
  expect(all(app.areas).find(({ id }) => id === 'nav_source_code')).toMatchObject({ url: `https://github.com/objectstack-ai/hoterp/tree/v${release.version}`, target: '_blank' });
});

/** The notices that the AGPL asks a program to show (sections 0 and 5 (d)): whose it is, under which licence, that there is no warranty, and where the licence is to read. */
it.each(['', '.zh-Hans'])('*About HotERP* stands before *Source Code* and names the owner, the licence and that there is no warranty (%s)', (language) => {
  const entries = all(app.areas).map(({ id }) => id).filter((id) => typeof id === 'string' && id.startsWith('nav_'));
  expect(entries[entries.indexOf('nav_source_code') - 1]).toBe('nav_about');
  expect(all(app.areas).find(({ id }) => id === 'nav_about')).toMatchObject({ type: 'doc', book: 'erp_user_manual', doc: 'erp_basics_about' });
  const page = readFileSync(`src/docs/erp_basics_about${language}.md`, 'utf8');
  for (const words of ['Copyright (C) 2026 ObjectStack AI LLC', '/LICENSE)', '/LICENSE-EXCEPTION.md)', language ? '不附带任何担保' : 'without any warranty']) expect(page).toContain(words);
});
