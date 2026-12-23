import { defineStack } from '@objectstack/spec';
import app from '../../objectstack.config';
import { LINE_GUARD, LINE_GUARD_CONDITION, MOVEMENT_GUARD, POST } from './posting';

// HotERP with the trial bodies in place of three stubs. TRIAL_GUARDS=0 leaves the hooks as stubs: `closedStates` alone.
const guards = process.env.TRIAL_GUARDS !== '0';
const HOOKS: Record<string, object> = {
  erp_movement_of_draft: { runAs: 'system', body: MOVEMENT_GUARD },
  erp_movement_line_of_draft: { runAs: 'system', body: LINE_GUARD, condition: { dialect: 'cel', source: LINE_GUARD_CONDITION } },
};
const withBody = (item: any, { body, ...changes }: any) => ({ ...item, ...changes, body: { ...item.body, source: body } });

export default defineStack({
  ...app,
  objects: app.objects!.map(({ actions, ...object }) => object), // an action the stack already lists is refused twice
  actions: app.actions!.map((action) => (action.name === 'erp_post_movement' ? withBody(action, { body: POST }) : action)),
  hooks: app.hooks!.map((hook) => (guards && HOOKS[hook.name] ? withBody(hook, HOOKS[hook.name]) : hook)),
} as Parameters<typeof defineStack>[0]);
