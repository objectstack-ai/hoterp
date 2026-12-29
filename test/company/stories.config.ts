import { defineStack } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import hoterp from '../kit/hoterp';
import { buttonOf, TOLD } from './story-jobs';

const jobs = hoterp.jobs!.map(({ name, body }) => ({ name, body: body as { source: string } }));
const missing = TOLD.filter((name) => !jobs.some((job) => job.name === name));
if (missing.length) throw new Error(`The app has no such job any more: ${missing.join(', ')}`);

/**
 * The app as it is published, for random stories (stories.test.ts). A job that ran by the clock would come between two steps, and the second calculation would not know between which. So the clock starts none
 * here, and the three that a story tells of have a button each, which runs the very script of the job.
 */
export default defineStack({
  ...hoterp,
  // `defineStack` has already put each action on its object, and refuses to find it in both places.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs!.map((job) => ({ ...job, schedule: { type: 'cron', expression: '0 0 29 2 *' } })),
  actions: [
    ...hoterp.actions!,
    ...jobs.filter(({ name }) => TOLD.includes(name)).map(({ name, body }) => defineAction({
      name: buttonOf(name), label: name, objectName: 'erp_item', type: 'script',
      body: { language: 'js', capabilities: ['api.read', 'api.write', 'api.transaction', 'log'], timeoutMs: 30_000, source: body.source },
    } as unknown as Parameters<typeof defineAction>[0])),
  ],
} as typeof hoterp);
