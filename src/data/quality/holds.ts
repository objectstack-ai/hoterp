import { defineSeed, type Seed } from '@objectstack/spec/data';
import { HoldDecision } from '../../objects/hold-decision.object.js';
import { Hold } from '../../objects/hold.object.js';
import { counted } from '../posted-stock.js';
import { inspectedAgain } from './inspections.js';
import saved from './saved.json' with { type: 'json' };

const env: Seed['env'] = ['dev'];

/** What was found not OK or was put aside, with each kind of decision once, and two about which nobody has decided. As the real actions wrote them: ./inspections.ts. */
export const heldGoods: Seed[] = [
  defineSeed(Hold, { env, externalId: 'id', records: counted(saved.erp_hold) }),
  ...inspectedAgain,
  defineSeed(HoldDecision, { env, externalId: 'id', records: counted(saved.erp_hold_decision) }),
];
