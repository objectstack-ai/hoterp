type Rows = (object: string) => Promise<Record<string, any>[]>;
/** The status of a document that has gone on. A draft, and a request that Purchasing has sent back, have not. */
const WENT_ON: Record<string, string[]> = {
  erp_purchase_order: ['confirmed', 'closed'], erp_sales_order: ['confirmed', 'closed'], erp_purchase_request: ['submitted', 'rejected', 'closed'], erp_stock_movement: ['posted', 'reversed'],
};
const asJson = (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : value);
const sameAs = (value: unknown) => JSON.stringify(asJson(value));

/**
 * What holds after every test (docs/stages/07/design.md, part 7C, *For the test kit*): a document that waits has not gone on and has exactly one open request, every open request has a document that waits,
 * and what was approved is what the last approved request asked for, or what an approver approved by pressing: then nobody had to be asked, and that version is what went on.
 */
export const approvalsOutOfStep = async (rows: Rows) => {
  const wrong: string[] = [];
  const requests = await rows('sys_approval_request');
  for (const [object, wentOn] of Object.entries(WENT_ON)) {
    const documents = await rows(object);
    const known = new Set(documents.map(({ id }) => id));
    for (const { id, status, approval, approved_version, went_on_version, approved_at } of documents) {
      const of = requests.filter((request) => request.object_name === object && request.record_id === id);
      const open = of.filter((request) => request.status === 'pending');
      if (open.length !== (approval === 'pending' ? 1 : 0)) wrong.push(`${object} ${id} is ${approval} with ${open.length} open requests`);
      if (approval === 'pending' && wentOn.includes(status)) wrong.push(`${object} ${id} waits and is ${status}`);
      if (!approved_version) continue;
      const [last] = of.filter((request) => request.status === 'approved').sort((a, b) => Number(new Date(b.created_at)) - Number(new Date(a.created_at)));
      const asked = last && sameAs(asJson(last.payload_json).asked_version);
      const byPressing = object === 'erp_stock_movement' ? status === 'posted' : Boolean(went_on_version);
      if (asked !== sameAs(approved_version) && !byPressing) wrong.push(`${object} ${id} was approved at ${approved_at} as nobody asked for it`);
    }
    for (const { record_id } of requests.filter((request) => request.object_name === object && request.status === 'pending')) if (!known.has(record_id)) wrong.push(`somebody is asked about ${object} ${record_id}, which is gone`);
  }
  return wrong;
};
