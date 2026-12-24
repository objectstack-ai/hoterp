import { defineStack } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';
import { BODIES, TEXTS } from './probes';

/** Puts a probe in the place of a text that lets everything pass, and says when there is none any more. */
const missing = new Set(TEXTS.map(([is]) => is));
const probed = (source: string) =>
  TEXTS.reduce((text, [is, probe]) => {
    if (!text.includes(is)) return text;
    missing.delete(is);
    return text.replace(is, () => probe);
  }, source);
const withProbes = <T extends { body?: unknown }>(one: T): T => {
  const body = one.body as { language: 'js'; source: string };
  return { ...one, body: { ...body, source: probed(body.source) } };
};
const hooks = hoterp.hooks!.map(withProbes);
const jobs = hoterp.jobs!.map(withProbes);
if (missing.size) throw new Error('a rule is written now: its probe is no longer needed');

/** The app as it is, with the probes, and its maintenance check every three seconds. `defineStack` has already put each action on its object. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  hooks,
  // The Chinese is keyed by what the action refuses today, so that stays declared.
  actions: hoterp.actions!.map((action) => {
    const probe = BODIES[action.name];
    return probe ? { ...action, ...probe, refusals: { ...action.refusals, ...probe.refusals } } : action;
  }),
  jobs: jobs.map((job) => (job.name === 'erp_check_maintenance' ? { ...job, schedule: { type: 'interval' as const, intervalMs: 3_000 } } : job)),
} as typeof hoterp);
