/**
 * Every refusal of stage 4, part 4A, by rule of docs/stages/04/design.md: the one place where their sentences are written. `refusals.ts` puts them together
 * with those of stages 1 and 2, which hold here too: units and decimals (rule 101), dates and closed periods, missing stock and batches (rule 110), and
 * reversing (rule 120). Its head says what a body passes. Besides that:
 *
 * - `document`: the number of the work order, issue or report that somebody works on; `order`: the number of a work order that stands behind it;
 * - `version`: of a bill of materials, which is named by its item and that;
 * - `operation`: number and name, as in '10 Assemble'; quantities are in the base unit and as text, in the item's decimals.
 *
 * Several findings are thrown as `reasons: [{ reason, params }, …]`, at most five and then `more` with their `count`; the sentence of the code then closes the
 * list (#95). One finding alone is thrown with its `reason`.
 *
 * Rules 105, 109, 111, 117, 121, 122 and 123 decide what happens and refuse nothing. Limits that need nothing but the record are on its fields.
 */
import { SENT_REASONS, SERVICE_REASONS, SUPPLIER_REASONS } from './outside-refusals.js';

const MORE = { message: 'And {{count}} more.' };

export const MAKING_REFUSALS = {
  // 101, 106, 114: how much of a product
  MADE_QUANTITY_NOT_POSSIBLE: {
    message: 'The quantity of {{item}} must be above zero.',
    status: 400,
    params: ['item', 'quantity', 'decimals'],
    reasons: {
      decimals: { message: '{{quantity}} of {{item}} has more decimals than the {{decimals}} this item is kept in.' },
      whole: { message: '{{item}} is kept in whole numbers, so {{quantity}} is not possible.' },
      negative: { message: 'A quantity of {{item}} cannot be below zero.' },
    },
  },
  // 101: the lines of a bill
  MATERIAL_IS_PRODUCT: {
    message: 'Line {{line}}: {{item}} is what this bill of materials makes, so it cannot be one of its materials.',
    status: 400,
    params: ['line', 'item'],
  },
  MATERIAL_NOT_WHOLE: {
    message: 'Line {{line}}: {{item}} is kept in whole numbers, so {{quantity}} is not possible. Write the bill of materials for more pieces, such as for 2 if one of them needs half.',
    status: 400,
    params: ['line', 'item', 'quantity'],
  },
  BATCHES_ARE_ISSUED: {
    message: 'Line {{line}}: {{item}} is kept in batches, so it is issued by hand. A report cannot know which batch was used.',
    status: 400,
    params: ['line', 'item'],
  },

  // 102: Activate
  BILL_NOT_ACTIVATED: {
    message: 'Version {{version}} of {{item}} is not activated.',
    status: 409,
    params: ['item', 'version', 'line', 'material', 'unit', 'lines', 'operations', 'number', 'operation', 'items', 'bills', 'count', 'left', 'service', 'plan', 'decimals'],
    reasons: {
      product_inactive: { message: '{{item}} is inactive.' },
      product_unit: { message: 'The base unit of {{item}} has changed since this bill of materials was saved. Save the quantity it makes again.' },
      product_quantity: { message: '{{item}} has changed, and the quantity that this bill of materials makes is no longer possible. Enter it again.' },
      no_lines: { message: 'It has no materials yet. Add at least one.' },
      too_many_lines: { message: 'It has {{lines}} materials, and at most 200 are possible.' },
      too_many_operations: { message: 'It has {{operations}} operations, and at most 50 are possible.' },
      same_number: { message: 'Two operations have the number {{number}}. Give each its own.' },
      material_inactive: { message: 'Line {{line}}: {{material}} is inactive.' },
      material_unit: { message: 'Line {{line}}: the base unit of {{material}} has changed since the line was saved. Save the line again.' },
      unit_gone: { message: 'Line {{line}}: {{material}} no longer has the unit {{unit | unit}}. Choose another unit.' },
      material_quantity: { message: 'Line {{line}}: {{material}} has changed, and this quantity of it is no longer possible. Enter it again.' },
      operation_elsewhere: { message: 'Line {{line}}: the operation that uses {{material}} belongs to another bill of materials. Choose one of this one, or none.' },
      ...SERVICE_REASONS,
      operation_not_reported: { message: 'Line {{line}}: {{operation}}, which uses {{material}}, is not reported. Mark it as reported, or choose another operation.' },
      batches: { message: 'Line {{line}}: {{material}} is kept in batches, so it is issued by hand.' },
      // 201 of docs/stages/06-quality/design.md
      plan_inactive: { message: '{{operation}}: the inspection plan {{plan}} is inactive. Choose another plan, or make it active first.' },
      // items: 'DESK, TOP, DESK'
      circle: { message: '{{item}} would be made of itself: {{items}}.' },
      // Several ticked in the list, as the first sentence. bills: 'DESK · 2, TOP · 1'
      others_active: { message: 'Activated ({{count}}): {{bills}}. Then {{item}} · {{version}} was refused, and those after it are as they were.' },
      none_active: { message: '{{item}} · {{version}} was refused, and no other one was activated.' },
      time_is_up: { message: 'Activated ({{count}}): {{bills}}. The other {{left}} are as they were, because one press has time for no more. Press Activate again for them.' },
      already_active: { message: 'There is nothing left to activate: they are active already, or a newer version that is ticked as well is.' },
      more: MORE,
    },
  },
  BILL_ALREADY_ACTIVE: { message: 'Version {{version}} of {{item}} is already active.', status: 409, params: ['item', 'version'] },
  // 103: New Version
  BILL_IS_DRAFT: { message: 'Version {{version}} of {{item}} is a draft. Change it there instead of making a new version.', status: 409, params: ['item', 'version'] },
  // 103: an activated bill
  BILL_JUST_ACTIVATED: {
    message: 'This bill of materials, version {{document}}, has just been activated, so your change was not saved. Make a new version to change it.',
    status: 409,
    params: ['document'],
  },

  // The states of a work order: who comes too late, and what goes with which state
  WORK_ORDER_JUST_CHANGED: {
    message: '{{document}} has just been released, finished or cancelled, so your change was not saved. To change it, reopen it first.',
    status: 409,
    params: ['document'],
  },
  WORK_ORDER_ALREADY_RELEASED: { message: '{{document}} is already released.', status: 409, params: ['document'] },
  // 107: everything is posted for a released order only
  WORK_ORDER_NOT_RELEASED: {
    message: '{{order}} is being changed. This can be done once the order is released again.',
    status: 409,
    params: ['order'],
    reasons: {
      never: { message: '{{order}} has not been released yet. Release it first.' },
      finished: { message: '{{order}} is finished. Reopen it and release it again first.' },
      cancelled: { message: '{{order}} is cancelled, and that is for good. Copy it to make the same again.' },
    },
  },
  WORK_ORDER_IS_DRAFT: {
    message: '{{document}} is a draft already. Change it, then release it.',
    status: 409,
    params: ['document'],
    reasons: {
      dates: { message: '{{document}} is a draft. Change its dates there, then release it.' },
      finish: { message: '{{document}} has never been released, so there is nothing to finish. Cancel it, or delete it.' },
      reserve: { message: '{{document}} is a draft. Release it: then it takes what is free.' },
      free: { message: '{{document}} has never been released, so nothing is reserved for it.' },
      missing: { message: '{{document}} has never been released, so nothing is needed for it yet. Release it first.' },
    },
  },
  WORK_ORDER_IS_FINISHED: { message: '{{document}} is finished. Reopen it first.', status: 409, params: ['document'] },
  WORK_ORDER_IS_CANCELLED: {
    message: '{{document}} is cancelled, and that is for good. Copy it to make the same again.',
    status: 409,
    params: ['document'],
  },
  WORK_ORDER_WAS_RELEASED: {
    message: '{{document}} has been released before, so it is not deleted. Cancel it, or finish it if something has been posted for it.',
    status: 409,
    params: ['document'],
  },

  // 104: which bill
  MADE_FOR_ANOTHER_ITEM: {
    message: 'The order makes {{item}}, but line {{order_line}} of {{order}}, which it is made for, asks for {{other_item}}.',
    status: 409,
    params: ['item', 'order', 'order_line', 'other_item'],
  },
  // orders: 'WO-000001, WO-000004', each made for a material of the next, and the last for one of the first
  MADE_IN_A_RING: {
    message: '{{document}} is not made for this material, because the orders would then wait for each other: {{orders}}.',
    status: 409,
    params: ['document', 'orders'],
    reasons: { own: { message: '{{document}} is not made for a material of its own.' } },
  },
  BILL_NOT_USABLE: {
    message: 'Version {{version}} of {{item}} has never been activated. Activate it, or choose another one.',
    status: 409,
    params: ['item', 'version', 'product'],
    reasons: {
      other_item: { message: 'This bill of materials makes {{item}}, and the order is for {{product}}. Choose one of {{product}}.' },
    },
  },
  BILL_NOT_LOADED: {
    message: '{{document}} has been released before, so its materials and operations are not replaced. Change them on the order.',
    status: 409,
    params: ['document'],
    reasons: { no_bill: { message: '{{document}} names no bill of materials. Choose one first.' } },
  },

  // 106: Release
  WORK_ORDER_NOT_READY: {
    message: '{{document}} is not released.',
    status: 409,
    params: [
      'document', 'item', 'quantity', 'decimals', 'line', 'material', 'warehouse', 'materials', 'operations', 'number', 'operation', 'work_center', 'before', 'given', 'processed',
      'good', 'most', 'count', 'orders', 'order', 'other_item', 'plan', 'service', 'supplier', 'sent',
    ],
    reasons: {
      quantity_zero: { message: 'The quantity of {{item}} must be above zero.' },
      quantity_decimals: { message: '{{quantity}} of {{item}} has more decimals than the {{decimals}} this item is kept in.' },
      product_service: { message: '{{item}} is a service, and a service is not made.' },
      product_inactive: { message: '{{item}} is inactive.' },
      product_unit: { message: 'The base unit of {{item}} has changed since the order was saved. Save its quantity again.' },
      product_warehouse_missing: { message: 'Choose the warehouse for the product.' },
      warehouse_inactive: { message: '{{warehouse}} is inactive. Choose another warehouse.' },
      too_many_materials: { message: 'It has {{materials}} materials, and at most 200 are possible.' },
      too_many_operations: { message: 'It has {{operations}} operations, and at most 50 are possible.' },
      same_number: { message: 'Two operations have the number {{number}}. Give each its own.' },
      material_service: { message: 'Line {{line}}: {{material}} is a service, and a service is never in stock.' },
      material_inactive: { message: 'Line {{line}}: {{material}} is inactive.' },
      material_unit: { message: 'Line {{line}}: the base unit of {{material}} has changed since the line was saved. Save the line again.' },
      material_warehouse_missing: { message: 'Line {{line}}: choose the warehouse for {{material}}.' },
      material_warehouse_inactive: { message: 'Line {{line}}: {{warehouse}} is inactive. Choose another warehouse for {{material}}.' },
      operation_not_reported: { message: 'Line {{line}}: {{operation}}, which uses {{material}}, is not reported. Mark it as reported, or choose another operation.' },
      batches: { message: 'Line {{line}}: {{material}} is kept in batches, so it is issued by hand.' },
      product_by_hand: { message: 'Line {{line}}: {{material}} is the product itself, so it is issued by hand.' },
      work_center_inactive: { message: '{{operation}}: {{work_center}} is inactive. Choose another work center.' },
      // 201 of docs/stages/06-quality/design.md
      plan_inactive: { message: '{{operation}}: the inspection plan {{plan}} is inactive. Choose another plan, or make it active first.' },
      ...SERVICE_REASONS,
      ...SUPPLIER_REASONS,
      // 107: an order that was released before, with other operations or another quantity
      operation_reported_on: { message: '{{operation}} has reports, so it has to stay one that is reported.' },
      more_than_given: { message: '{{operation}} has already processed {{processed}}, and {{before}} before it has passed on {{given}}.' },
      more_than_wanted: { message: '{{operation}} has already passed on {{good}}, and with this quantity at most {{most}} are wanted.' },
      ...SENT_REASONS,
      due_before_start: { message: 'It is due before it starts.' },
      made_for_another_item: { message: 'It makes {{item}}, but line {{line}} of {{order}}, which it is made for, asks for {{other_item}}. Choose something else that it is made for, or nothing.' },
      ring: { message: 'It is made for a material of an order that in the end waits for this one: {{orders}}. Choose something else that it is made for, or nothing.' },
      own_material: { message: 'It is made for a material of its own. Choose something else that it is made for, or nothing.' },
      more: MORE,
    },
  },
  DUE_BEFORE_START: { message: 'The order cannot be due on {{due_on}}, because it starts on {{start_on}}.', status: 400, params: ['due_on', 'start_on'] },

  // 106: on an order that was released before
  WORK_CENTER_INACTIVE: { message: '{{work_center}} is inactive. Choose another work center.', status: 409, params: ['work_center'] },

  // 104, 107: what stays on an order
  WORK_ORDER_KEEPS_PRODUCT: {
    message: 'The product of {{document}} does not change any more. Delete this draft and make a new order for the other product.',
    status: 409,
    params: ['document'],
    reasons: {
      released: { message: '{{document}} has been released before, so its product stays. Make a new order for the other product.' },
      bill: { message: '{{document}} has been released before, so its bill of materials stays. Change its materials and operations on the order.' },
    },
  },
  MATERIAL_STAYS: {
    message: 'Line {{line}} of {{document}} has been released, so its item and its warehouse stay. Lower its quantity instead, and add a line for the other one.',
    status: 409,
    params: ['document', 'line', 'item'],
    reasons: {
      named: { message: 'Line {{line}} of {{document}} is not deleted, because {{item}} has been issued, brought back or taken for it. Set its quantity to zero instead.' },
      how_taken: { message: 'Line {{line}} of {{document}}: {{item}} has been issued, brought back or taken already, so how it is taken stays.' },
    },
  },
  OPERATION_STAYS: {
    message: '{{operation}} of {{document}} has reports, so it is not deleted.',
    status: 409,
    params: ['document', 'operation', 'later'],
    reasons: {
      reported: { message: '{{operation}} of {{document}} has reports, so it stays one that is reported.' },
      last: { message: 'Pieces of {{document}} have been reported, so its last operation, {{operation}}, is not deleted and keeps its number.' },
      behind: { message: 'Pieces of {{document}} have been reported, so no operation comes after its last one, {{operation}}.' },
      // 211 of docs/stages/06-quality/design.md
      plan: { message: '{{later}} of {{document}} has processed pieces, and {{operation}} before it is not reported. So it gets no inspection plan: it would have passed on none of them.' },
    },
  },

  // 108: Finish and Cancel
  WORK_ORDER_NOT_FINISHED: {
    message: '{{document}} is not finished. Put this right, or tick Finish Anyway.',
    status: 409,
    params: ['document', 'item', 'quantity', 'operation', 'made', 'count'],
    reasons: {
      owed: { message: '{{operation}}: {{quantity}} {{item}} have been used but not yet taken from the stock. A report for this operation takes them, also one without pieces.' },
      not_issued: { message: '{{made}} have been made, but no {{item}} was issued.' },
      more: MORE,
    },
  },
  WORK_ORDER_HAS_POSTINGS: {
    message: '{{document}} is not cancelled, because these have been posted for it: {{documents}}. Reverse them first, or finish the order.',
    status: 409,
    params: ['document', 'documents'],
  },

  // 110: what a line of an issue or a return names
  MATERIAL_NOT_OF_ORDER: {
    message: 'Line {{line}}: this material belongs to {{other_order}}, and {{document}} is for {{order}}.',
    status: 409,
    params: ['line', 'document', 'order', 'other_order'],
    reasons: {
      gone: { message: 'Line {{line}}: this material of {{order}} has been deleted. Choose another one, or leave it empty.' },
    },
  },
  NOT_THE_MATERIALS_ITEM: {
    message: 'Line {{line}}: the material of {{order}} is {{other_item}} and not {{item}}. Choose the material again, or leave it empty.',
    status: 409,
    params: ['line', 'order', 'item', 'other_item'],
  },
  TOO_MANY_MATERIALS: {
    message: 'Line {{line}}: {{item}} cannot be added to {{order}}, because an order has at most 200 materials.',
    status: 409,
    params: ['line', 'item', 'order'],
  },
  // 110, 113, 120: never less used than zero
  LESS_USED_THAN_ZERO: {
    message: 'Line {{line}}: {{quantity}} {{item}} cannot come back, because {{order}} has used {{used}}.',
    status: 409,
    params: ['line', 'item', 'batch', 'order', 'quantity', 'used', 'document'],
    reasons: {
      batch: { message: 'Line {{line}}: {{quantity}} {{item}} of batch {{batch}} cannot come back, because {{order}} has used {{used}} of it.' },
      reversing: { message: '{{document}} cannot be reversed, because some of its {{item}} has been brought back already. Reverse the return first.' },
      reversing_batch: { message: '{{document}} cannot be reversed, because some of its {{item}} of batch {{batch}} has been brought back already. Reverse the return first.' },
    },
  },

  // 113, 120: through no day more has come back than had left
  CAME_BACK_TOO_EARLY: {
    message: '{{item}} cannot come back like this: through {{day}}, {{left}} had left for {{order}}, and {{back}} would have come back, the last of it with {{return}}. Correct the date or the quantity.',
    status: 409,
    params: ['document', 'item', 'batch', 'order', 'day', 'left', 'back', 'return'],
    reasons: {
      batch: {
        message:
          '{{item}} of batch {{batch}} cannot come back like this: through {{day}}, {{left}} had left for {{order}}, and {{back}} would have come back, the last of it with {{return}}. Correct the date or the quantity.',
      },
      reversing: { message: '{{document}} cannot be reversed: without it, {{left}} {{item}} had left for {{order}} through {{day}}, but {{back}} had come back. Reverse {{return}} first.' },
      reversing_batch: {
        message: '{{document}} cannot be reversed: without it, {{left}} {{item}} of batch {{batch}} had left for {{order}} through {{day}}, but {{back}} had come back. Reverse {{return}} first.',
      },
    },
  },

  // 112, 113: Issue and Return when no draft comes out
  NOTHING_TO_ISSUE: {
    message: 'Nothing was issued for {{document}}.',
    status: 409,
    params: ['document', 'items', 'drafts', 'inspections', 'holds', 'batches'],
    reasons: {
      nothing_needed: { message: '{{document}} needs nothing more that is issued by hand.' },
      // items: 'GLUE 2 (MAIN), OIL 0.5 (MAIN)'
      missing: { message: 'These materials are not in the stock, or are reserved for other orders: {{items}}.' },
      drafts: { message: 'These drafts already hold what is there: {{drafts}}.' },
      // Rule 274 of docs/stages/05/design.md. items: 'HANGER (20 Coat)'
      sent: { message: 'These materials go to a supplier, so use Send on the operation: {{items}}.' },
      // Rule 218 of docs/stages/06-quality/design.md
      waiting: { message: 'These materials wait for inspection: {{items}} ({{inspections}}).' },
      held: { message: 'These materials are held: {{items}} ({{holds}}).' },
      blocked: { message: 'These materials are of a blocked batch: {{items}} ({{batches}}).' },
    },
  },
  NOTHING_TO_BRING_BACK: {
    message: 'Nothing that was issued for {{document}} is left to bring back.',
    status: 409,
    params: ['document', 'drafts'],
    reasons: { drafts: { message: 'These draft returns already hold what can come back: {{drafts}}.' } },
  },

  // 114: what a report needs
  REPORT_IS_EMPTY: { message: 'Enter good pieces, scrapped pieces or minutes.', status: 400 },
  SCRAP_REASON_MISSING: { message: 'Choose the reason for the scrap.', status: 400 },
  OPERATION_NOT_REPORTED: {
    message: '{{operation}} of {{order}} is not one that is reported.',
    status: 409,
    params: ['operation', 'order'],
    reasons: { other_order: { message: '{{operation}} is not an operation of {{order}}. Choose it again.' } },
  },
  MINUTES_NOT_POSSIBLE: {
    message: 'Minutes are a whole number, zero or more.',
    status: 400,
    params: ['minutes'],
    // 119
    reasons: { too_long: { message: 'It is {{minutes}} minutes since Start. Enter the minutes yourself.' } },
  },

  // 115: not more than was given, and not more than is wanted
  MORE_THAN_GIVEN: {
    message: '{{processed}} at {{operation}} are too many, because {{given}} are ready there.',
    status: 409,
    params: ['operation', 'before', 'processed', 'given', 'document', 'waiting', 'held'],
    reasons: {
      // 210 of docs/stages/06-quality/design.md
      not_passed_on: { message: '{{processed}} at {{operation}} are too many, because {{given}} are ready there. Of the pieces of {{before}}, {{waiting}} wait to be inspected and {{held}} are held.' },
      reversing: { message: '{{document}} cannot be reversed, because {{operation}} has already processed what {{before}} passed on. Reverse its reports first.' },
    },
  },
  MORE_THAN_WANTED: {
    message: '{{good}} good at {{operation}} are too many, because {{order}} still wants {{most}}. Ask Production to raise the quantity of the order.',
    status: 409,
    params: ['operation', 'order', 'good', 'most'],
  },

  // 116: taken when reported
  MATERIALS_MISSING: {
    message: 'Nothing was reported. With what is there, {{pieces}} can be reported, good and scrapped together. If the pieces are there all the same, tick Report Anyway.',
    status: 409,
    params: ['item', 'warehouse', 'asked', 'there', 'pieces', 'count'],
    reasons: {
      item: { message: 'Not enough {{item}} in {{warehouse}}: {{asked}} needed, {{there}} can be taken.' },
      more: MORE,
    },
  },

  // 118: the batch of what was made
  BATCH_NUMBER_NOT_USED: {
    message: '{{item}} is not kept in batches. Remove the batch number.',
    status: 400,
    params: ['item', 'operation'],
    reasons: { not_last: { message: 'Only the last operation brings pieces into stock, and {{operation}} is not that. Remove the batch number.' } },
  },

  // 119: Start and Stop
  NOT_STARTED: { message: 'Nobody has started at {{operation}}.', status: 409, params: ['operation'], reasons: { you: { message: 'You have not started at {{operation}}.' } } },
  STARTED_BY_ANOTHER: { message: '{{person}} started this. Only {{person}} or Production stops it.', status: 403, params: ['person'] },

  // 128: Make and Make What Is Missing
  NOTHING_TO_MAKE: {
    message: 'No work order was made.',
    status: 409,
    params: ['items', 'drafts', 'document'],
    reasons: {
      // On reorder levels, all that was found: refuseAll('NOTHING_TO_MAKE', found, {}, null). items: 'DESK @ MAIN, TOP @ SHOP'
      planned: { message: 'Planned by need, so the plan says what to make: {{items}}. See Suggestions, view To Make.' }, // on an order too, with their codes alone
      not_low: { message: 'Not low, so there is nothing to make: {{items}}.' },
      drafts: { message: 'These drafts already ask for {{items}}: {{drafts}}.' },
      no_bill: { message: 'No bill of materials is active for {{items}}. Activate one, or order these items.' },
      part_on_drafts: { message: 'These drafts already ask for a part of {{items}}: {{drafts}}.' }, // of what has no bill
      // On an order. items: 'BOARD 12, GLUE 0.5'
      nothing_missing: { message: 'Nothing is missing for {{document}}: stock and what is on its way cover it.' },
      covered: { message: 'These drafts already cover what is missing for {{document}}: {{drafts}}. Release, submit or confirm them.' },
      put_right: { message: 'Put the quantity right first, because it cannot be released, submitted or confirmed as it is: {{drafts}}.' },
      bought: { message: 'No bill of materials is active for what is missing for {{document}}: {{items}}. Press Request What Is Missing to have it bought.' },
      bought_in_part: { message: 'These drafts already ask for a part of that: {{drafts}}.' },
    },
  },

  // What changes in rules 4 and 50 of stages 1 and 2
  ITEM_IS_MADE: {
    message: '{{item}} is on a bill of materials or a work order, so its base unit, its decimals and whether it is kept in batches cannot change any more.',
    status: 409,
    params: ['item'],
    reasons: { kind: { message: '{{item}} is on a bill of materials or a work order, so it cannot change between stock and service any more.' } },
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
