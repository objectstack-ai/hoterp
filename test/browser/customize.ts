import { expect } from '@playwright/test';
import type { RunningApp } from '../kit/app';

const APP = 'app.objectstack.hoterp';

/** What an administrator changes in the source of a page in App Studio, as src/docs/erp_setup_papers.md says. */
export const customize = async ({ owner, origin }: RunningApp, name: string, to: (page: string) => string) => {
  const pair = await owner.call('POST', `/packages/${APP}/ensure-customization`, {});
  expect(pair.ok, pair.message).toBe(true);
  const answer = await (await fetch(`${origin}/api/v1/meta/page/${name}`, { headers: { authorization: `Bearer ${(owner as unknown as { token: string }).token}` } })).json();
  const page = (answer.data ?? answer).item ?? answer.data ?? answer;
  const saved = await owner.call('PUT', `/meta/page/${name}?package=${APP}.custom`, { ...JSON.parse(to(JSON.stringify(page))), overrides: { package: APP, basedOn: '0.1.0' } });
  expect(saved.ok, `${saved.status} ${saved.code} ${saved.message}`).toBe(true);
};
