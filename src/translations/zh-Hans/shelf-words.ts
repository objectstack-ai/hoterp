/** Words that shelves bring to several objects: docs/stages/07/design.md, part 7E. */
type Fields = Record<string, { label: string; help?: string }>;

export const SHELF = { label: '货架' };
const placeOfShelf = { label: '货架排序' };
/** For the prints and for sorting. */
export const shelfOfLine = (help: string) => ({ shelf: { ...SHELF, help }, shelf_place: placeOfShelf }) satisfies Fields;
export const TAKEN_OR_PUT_BACK = '从哪个货架取货，或放回哪个货架。可以用“分配批次和货架”自动填写。';
export const onShelves = { on_shelves: { label: '仓库有货架' } } satisfies Fields;

/** The button Fill In. */
export const FILL_IN = {
  label: '分配批次和货架',
  description: '把没有批次或货架的行分配到现有库存：先到期的批次先用，同一批次先取未上架的，再按货架顺序取。',
  successMessage: '批次和货架已填好。',
  outcomeMessages: { partly: '库存不够每一行使用，数量不足的行数：{{ result.left }}。', nothing: '每一行都已填好从哪里取货。' },
};
/** The button Move, on an inspection and on a hold. */
export const MOVE = {
  label: '移动',
  submitText: '移动',
  successMessage: '货物现在在 {{ result.shelf }}。',
  outcomeMessages: { off: '货物现在不在任何货架上。' },
  params: { shelf: { label: '货架', helpText: '要放到哪个货架。留空表示从货架上取下。' } },
};
