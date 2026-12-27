/**
 * A calculation that says at once what comes out: one piece of every active item that is planned by need, into the main warehouse, today. For tests of the run itself, which do not ask what the plan
 * says but whether it is there in full. The calculation of the app is src/planning/calculate.ts.
 */
export const ONE_PIECE_EACH = `
const calculate = async ({ today, settings, items }, pause) => {
  const inOrder = [...items].sort((one, other) => (one.code < other.code ? -1 : 1));
  await pause?.();
  const place = settings.main_warehouse;
  return {
    suggestions: inOrder.filter(({ active }) => active).map((item) => ({
      item: item.id, place, kind: item.get_it_by === 'making' ? 'make' : 'order', quantity: 100000, needed_on: today, start_on: today, ready_on: today, late_by: null,
      minimum_only: true, opened_by_minimum: true, waits_for: [], needs: [{ kind: 'minimum', id: null, quantity: 100000, day: today }], more_needs: 0,
    })),
    messages: [],
    lateLines: [],
    items: inOrder.map((item) => ({
      item: item.id, place, cover: 0, cover_counted: 0, cover_without_suggestions: 0, problems: item.active ? [] : [{ reason: 'inactive', items: [], work_orders: [] }],
    })),
  };
};
`;
