import type { Browser, BrowserContext } from '@playwright/test';
import { devices, expect } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { openCompany, type KeptCompany } from '../company';
import { loadCompany, PEOPLE, type Person } from '../company-data';
import { month, type Month } from '../month';
import { Desk, type Screen } from './desk';
import { readWords, type Language, type Words } from './words';

const { defaultBrowserType: _, ...PHONE } = devices['iPhone 13']; // the browser is the one that runs
const SCREENS = { computer: { viewport: { width: 1440, height: 900 } }, phone: PHONE } as const;
const LOCALES = { en: 'en-US', 'zh-Hans': 'zh-CN' } as const;

/** `KEPT_DAYS=folder` keeps the company at the end of each day, and `FROM_DAY=2027-03-10` begins with that day instead of the first: for whoever writes a step or looks into a failure. ⛔ Never in CI, where the whole month is told. */
const { KEPT_DAYS, FROM_DAY } = process.env;
interface Kept {
  company: KeptCompany;
  ids: Record<string, string>;
  numbers: Record<string, string>;
}

/** The company of the story, whose people each sit at a screen of their own. */
export class Office {
  /** The numbers of the documents by the names that the steps give them, as the pages said them. */
  readonly numbers: Record<string, string> = {};
  private readonly desks = new Map<string, Desk>();
  private contexts: BrowserContext[] = [];

  private constructor(
    private readonly browser: Browser,
    private readonly artifact: string,
    readonly words: Words,
    /** What most people of this run sit at. */
    readonly screen: Screen,
    readonly month: Month,
    private isLoaded: boolean,
  ) {}

  static async open(browser: Browser, artifact: string, language: Language, screen: Screen) {
    const kept = KEPT_DAYS && FROM_DAY ? (JSON.parse(await readFile(join(KEPT_DAYS, `${language}-before-${FROM_DAY}.json`), 'utf8')) as Kept) : undefined;
    // Nobody has a right yet. The positions, which the menu goes by too, are given on the first day.
    const nobodyMay = Object.fromEntries(Object.keys(PEOPLE).map((person) => [person, undefined])) as Record<Person, undefined>;
    const office = new Office(browser, artifact, await readWords(artifact, language), screen, month(await openCompany(nobodyMay, kept?.company)), Boolean(kept));
    Object.assign(office.month.ids, kept?.ids);
    Object.assign(office.numbers, kept?.numbers);
    return office;
  }

  /** The server starts, and on the first day the company is loaded, as in the other layers. Then the plan of the night is there. */
  async begin(date: string) {
    const { month } = this;
    await this.leave();
    await month.begin(this.artifact, `${date}T09:00:00Z`);
    if (!this.isLoaded) {
      for (const [person, position] of Object.entries(PEOPLE) as [Person, string][]) {
        const user_id = (await month.day.people[person].call('GET', '/auth/get-session')).data.user.id;
        expect(await month.day.owner.call('POST', '/data/sys_user_position', { user_id, position })).toMatchObject({ ok: true });
      }
      await loadCompany(month);
      this.isLoaded = true;
    }
    await month.planOfTheNight();
  }
  /** Everybody goes home, and the server ends. The company is kept for the next day when somebody has asked for it. */
  async end(language: Language, tomorrow?: string) {
    await this.leave();
    await this.month.company.stop();
    if (!KEPT_DAYS || !tomorrow) return;
    const name = `hoterp_kept_${language}_${tomorrow}`.toLowerCase().replaceAll('-', '_');
    const kept: Kept = { company: await this.month.company.keep(name), ids: this.month.ids, numbers: this.numbers };
    await mkdir(KEPT_DAYS, { recursive: true });
    await writeFile(join(KEPT_DAYS, `${language}-before-${tomorrow}.json`), JSON.stringify(kept));
  }
  private async leave() {
    for (const context of this.contexts) await context.close();
    this.contexts = [];
    this.desks.clear();
  }

  /** Somebody at the screen of the run, or at a computer for what nobody does on a phone. Whoever comes for the first time on a day signs in. Their browser has the day of the server. */
  async at(person: Person, screen = this.screen): Promise<Desk> {
    const place = `${person}, ${screen}`;
    const there = this.desks.get(place);
    if (there) return there;
    const { origin, people, now } = this.month.day;
    const context = await this.browser.newContext({ ...SCREENS[screen], locale: LOCALES[this.words.language], timezoneId: 'UTC' });
    this.contexts.push(context);
    await context.clock.install({ time: now() });
    const desk = new Desk(await context.newPage(), this.words, screen);
    this.desks.set(place, desk);
    await desk.signIn(origin, people[person].email, people[person].password);
    return desk;
  }
  /** The number of a document that has a name. */
  of(name: string) {
    if (!this.numbers[name]) throw new Error(`No document is called ${name}`);
    return this.numbers[name];
  }
  know(name: string, number: string) {
    return (this.numbers[name] = number);
  }
}
