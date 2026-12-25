import { defineStack } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import hoterp from '../../kit/hoterp';

const { source } = hoterp.jobs!.find(({ name }) => name === 'erp_check_reorder_levels')!.body as { source: string };

/** The app as it is, with its hourly check as a button, so that a test can take the time of it. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: [],
  actions: [...hoterp.actions!, defineAction({
    name: 'probe_check', label: 'probe_check', objectName: 'erp_reorder_level', type: 'script', locations: ['record'],
    body: { language: 'js', source: `const started = Date.now();\nawait (async () => {\n${source}\n})();\nreturn { took: Date.now() - started };`, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
  })],
});
