import { describe, expect, it } from 'vitest';
import * as actions from '../../src/actions/index';
import * as objects from '../../src/objects/index';
import { BILL_FIELDS, BILL_LINE_FIELDS } from '../../src/logic/correct/bills';
import { GOODS_FIELDS, GOODS_LINE_FIELDS } from '../../src/logic/correct/goods';
import { ISSUE_FIELDS, ISSUE_LINE_FIELDS } from '../../src/logic/correct/issue';
import { MOVEMENT_FIELDS, MOVEMENT_LINE_FIELDS } from '../../src/logic/correct/movement';
import { PAYMENT_FIELDS, PAYMENT_LINE_FIELDS } from '../../src/logic/correct/payments';

/**
 * Rule 408 of docs/stages/07/design.md: *Correct* takes along everything that a person entered. What a person can fill in is what is not read-only. A field that is added to one of these documents and
 * forgotten here would be lost without a word.
 */
const COPIED: [object: string, date: string, fields: readonly string[], lines: readonly string[]][] = [
  ['erp_stock_movement', 'movement_date', MOVEMENT_FIELDS, MOVEMENT_LINE_FIELDS],
  ['erp_purchase_receipt', 'receipt_date', GOODS_FIELDS.receipt, GOODS_LINE_FIELDS.receipt],
  ['erp_delivery', 'delivery_date', GOODS_FIELDS.delivery, GOODS_LINE_FIELDS.delivery],
  ['erp_material_issue', 'issue_date', ISSUE_FIELDS, ISSUE_LINE_FIELDS],
  ['erp_sales_bill', 'bill_date', BILL_FIELDS.sales, BILL_LINE_FIELDS.sales],
  ['erp_purchase_bill', 'bill_date', BILL_FIELDS.purchase, BILL_LINE_FIELDS.purchase],
  ['erp_customer_payment', 'payment_date', [...PAYMENT_FIELDS, 'customer'], [...PAYMENT_LINE_FIELDS, 'receivable', 'customer']],
  ['erp_supplier_payment', 'payment_date', [...PAYMENT_FIELDS, 'supplier'], [...PAYMENT_LINE_FIELDS, 'payable', 'supplier']],
];
/** What a person fills in and Correct works out by itself or leaves behind, each with the reason. */
const LEFT: Record<string, string> = {
  ...Object.fromEntries(COPIED.slice(0, 4).map(([object]) => [`${object}_line.scanned_barcode`, 'It is emptied when the line is saved: what was scanned is in the other fields.'])),
  ...Object.fromEntries(['erp_sales_bill', 'erp_purchase_bill'].flatMap((object) => [
    [`${object}.due_date`, 'Rule 409, with the date.'],
    [`${object}.from_spreadsheet`, 'It is hidden and only for an import, whose checks a person has no part in.'], [`${object}.spreadsheet_date`, 'As the tick beside it.'],
  ])),
};

describe('Correct takes along what a person entered', () => {
  it.each(COPIED)('%s', (object, date, fields, lines) => {
    const enteredOn = (name: string) => {
      const { nameField, fields: all } = Object.values(objects).find((one) => one.name === name)!;
      return Object.entries(all as Record<string, { type: string; readonly?: boolean; hidden?: boolean }>)
        .filter(([field, { type, readonly }]) => !readonly && !['formula', 'summary', 'autonumber', 'master_detail'].includes(type) && field !== nameField).map(([field]) => field);
    };
    const forgotten = [
      ...enteredOn(object).filter((field) => field !== date && !fields.includes(field)).map((field) => `${object}.${field}`),
      ...enteredOn(`${object}_line`).filter((field) => !lines.includes(field)).map((field) => `${object}_line.${field}`),
    ].filter((field) => !(field in LEFT));
    expect(forgotten).toEqual([]);
  });

  it('is a button of every document that can be reversed, but for those that the rule leaves out', () => {
    const names = new Set(Object.values(actions).map(({ name, objectName }) => `${name}|${objectName}`));
    const reversed = Object.values(actions).filter(({ name }) => /^erp_reverse_/.test(name)).map(({ objectName }) => objectName as string);
    const without = [...new Set(reversed)].filter((object) => !names.has(`erp_correct_${object.slice('erp_'.length)}|${object}`));
    // Rule 410: a report of work is reversed and entered again. What a cost entry adds has a rule of its own (76).
    expect(without.sort()).toEqual(['erp_cost_entry', 'erp_production_report']);
  });
});
