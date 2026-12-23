import { defineStack } from '@objectstack/spec';
import { stockActions } from './actions';
import { itemStock, stockLedger } from './objects';
import { stockClerk, stockIssueCapability } from './security';

// A test fixture, not part of HotERP: nothing in src/ reads it and the product's build does not load it. It holds the least
// an application needs to show whether issuing stock is safe when many people do it at once: one balance row per item, one
// ledger, and the same issue written in several ways (actions.ts). It proves that test/kit can tell a safe one from an unsafe one.
export default defineStack({
  manifest: {
    id: 'test.hoterp.stock-fixture',
    namespace: 'fix',
    version: '0.0.0',
    type: 'app',
    name: 'Stock fixture',
    engines: { protocol: '^19' },
  },
  objects: [itemStock, stockLedger],
  actions: stockActions,
  capabilities: [stockIssueCapability],
  permissions: [stockClerk],
});
