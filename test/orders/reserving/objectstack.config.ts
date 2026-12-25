import { defineStack } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import hoterp from '../../kit/hoterp';
import { ShareOutFreeStock } from '../../../src/jobs/share-out-free-stock.job';
import { POSTING_REFUSALS } from '../../../src/posting/posting';
import { refusals } from '../../../src/posting/refusals';

/** A button's body may take 30 seconds, so one press ends in time and the next goes on, as the next run of the job does. */
const PRESS = { of: '48e4', to: '20_000' }; // as the build writes 480,000
const { source, ...body } = hoterp.jobs!.find((job) => job.name === ShareOutFreeStock.name)!.body as { language: 'js'; source: string };
if (source.split(PRESS.of).length !== 2) throw new Error('the job no longer says how long a run may take');

/**
 * The app as it is, with the job of rule 43 behind a button, because a test cannot start a job of a running server. The clock does not start it here: it
 * would share out in the middle of a test. `defineStack` has already put each action on its object, and refuses to find it in both places.
 */
export default defineStack({
  ...hoterp,
  jobs: hoterp.jobs?.map((job) => (job.name === ShareOutFreeStock.name ? { ...job, enabled: false } : job)),
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  actions: [...hoterp.actions!, defineAction({
    name: 'test_share_out', label: 'Share Out', objectName: 'erp_sales_order', type: 'script', locations: ['list'],
    refusals: refusals(...POSTING_REFUSALS), body: { ...body, source: source.replace(PRESS.of, PRESS.to), timeoutMs: 30_000 } as never,
  })],
});
