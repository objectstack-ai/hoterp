import { describe, expect, it } from 'vitest';
import app from '../src/apps/main.app';
import * as objects from '../src/objects';
import * as pages from '../src/pages';

type Node = Record<string, unknown>;
const isNode = (value: unknown): value is Node => !!value && typeof value === 'object' && !Array.isArray(value);
const all = (value: unknown): Node[] => (Array.isArray(value) ? value.flatMap(all) : isNode(value) ? [value, ...Object.values(value).flatMap(all)] : []);

/** The objects that point at another one: the platform reads them for its page by itself. */
const pointingAt = (target: unknown) =>
  Object.values(objects as Node)
    .filter((object): object is Node => isNode(object) && isNode(object.fields))
    .filter((object) => Object.values(object.fields as Node).some((field) => isNode(field) && ['lookup', 'master_detail'].includes(String(field.type)) && field.reference === target))
    .map((object) => object.name);

// In a menu of modules a list is left out of a record's page, without a word, when the platform has not read its object: hoterp#526.
describe('The pages of records, with a menu in modules', () => {
  const listed = Object.values(pages as Node).flatMap((value) => (Array.isArray(value) ? value : [value])).filter(isNode)
    .filter((page) => page.type === 'record' && page.kind === 'slotted')
    .flatMap((page) => {
      const children = pointingAt(page.object);
      return all(page.slots).filter((node) => node.type === 'record:related_list').map((node) => (node.properties as Node).objectName as string).filter((name) => !children.includes(name));
    });
  const required = all(app.areas).map((entry) => entry.requiresObject);

  it('list what is no child of their record only when an entry of the menu requires it', () => {
    expect(listed).toEqual(expect.arrayContaining(['erp_hold', 'erp_payable_entry']));
    expect([...new Set(listed)].filter((name) => !required.includes(name))).toEqual([]);
  });
});

/** The menu opens lists that collect lines of many documents, such as *To Deliver*. A list has no record to look at, so what asks for one hides the button there. */
it('A list of the menu offers to add no line of a document', () => {
  const lines = Object.values(objects as Node).filter(isNode).filter(({ fields }) => isNode(fields) && Object.values(fields).some((field) => isNode(field) && field.type === 'master_detail'));
  const listed = lines.filter(({ name }) => all(app.areas).some((entry) => entry.objectName === name));
  expect(listed.map(({ name }) => name)).toEqual(expect.arrayContaining(['erp_cost_entry_line', 'erp_purchase_bill_line', 'erp_stock_movement_line', 'erp_sales_order_line']));
  expect(listed.filter(({ userActions }) => !JSON.stringify(userActions ?? {}).includes('record.id != null')).map(({ name }) => name)).toEqual([]);
});
