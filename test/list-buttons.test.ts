import { expect, test } from 'vitest';
import config from '../objectstack.config.js';

type Button = { name: string; operation: string; requiredPermissions?: string[] };

// The platform gives no action to somebody who may not read a field that the action names. Its button in a list stays, and pressing it does nothing but says that it worked.
test('a button for ticked rows asks for the same permissions as its action', () => {
  const lists = config.views!.flatMap((view) => [view.list, ...Object.values(view.listViews ?? {})]) as ({ bulkActionDefs?: Button[] } | undefined)[];
  const buttons = lists.flatMap((list) => list?.bulkActionDefs ?? []).filter(({ operation }) => operation === 'custom');
  const actions = new Map([...config.actions ?? [], ...(config.objects ?? []).flatMap(({ actions = [] }) => actions)].map(({ name, requiredPermissions }) => [name, requiredPermissions]));
  expect(buttons.length).toBeGreaterThan(0);
  expect(Object.fromEntries(buttons.map(({ name, requiredPermissions }) => [name, requiredPermissions]))).toEqual(Object.fromEntries(buttons.map(({ name }) => [name, actions.get(name)])));
});
