import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { bootStack } from './kit/boot';
import config from '../objectstack.config';
import { main } from '../src/apps';

// The mark is drawn once, in `assets/icon.svg`. The app carries a copy of it as a `data:` URI and the
// website keeps one as its tab icon, and a copy drifts. Node's `fetch` reads the URI as a browser reads
// an `<img src>`, so a `#` left raw, which would cut the picture off, fails here.
describe('the HotERP mark is the same picture everywhere', () => {
  const icon = readFileSync(new URL('../assets/icon.svg', import.meta.url));
  let stack: VerifyStack;
  let branding: { logo?: string; favicon?: string };

  beforeAll(async () => {
    stack = await bootStack(config);
    const res = await stack.apiAs(await stack.signIn(), 'GET', `/meta/app/${main.name}`);
    const body = await res.json();
    const envelope = body?.data ?? body;
    branding = (envelope?.item ?? envelope)?.branding ?? {};
  });

  afterAll(async () => {
    await stack?.stop();
  });

  it('the app shows it in the menu and on the browser tab', async () => {
    expect(branding.favicon).toBe(branding.logo);
    const res = await fetch(branding.logo ?? '');
    expect(res.headers.get('content-type')).toBe('image/svg+xml');
    expect(Buffer.from(await res.arrayBuffer()).toString('utf8')).toBe(icon.toString('utf8'));
  });

  it('the website shows it on the browser tab', () => {
    expect(readFileSync(new URL('../apps/site/app/icon.svg', import.meta.url)).toString('utf8')).toBe(icon.toString('utf8'));
  });
});
