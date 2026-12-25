import assert from 'node:assert/strict';
import { workshop } from '../making/workshop';
import type { InspectionRoom } from './inspection-room';

/** A released work order that needs 10 of this item, to be handed out. Goods are bought for its `material`. */
export const workThatNeeds = async (room: Pick<InspectionRoom, 'create' | 'idOf' | 'press' | 'rows'>, item: string) => {
  const { id } = await workshop(room as never).draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
  await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Make', reported: true });
  const material = await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf(item), base_quantity: 1, how_taken: 'by_hand' });
  const press = async (action: string) => {
    const { ok, message } = await room.press('erp_work_order', action, id, 'production');
    assert.ok(ok, message);
  };
  await press('erp_release_work_order');
  return {
    id: id as string,
    material: material.id as string,
    press,
    reserved: async () => Number((await room.rows('erp_work_order_material', { id: material.id }))[0].reserved_quantity),
  };
};
