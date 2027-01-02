import { expect, type Locator, type Page } from '@playwright/test';
import { messagesGone } from '../../browser/messages';
import { BOX, METRE, PIECE } from '../company-data';
import type { Words } from './words';

export type Screen = 'computer' | 'phone';
/** What somebody enters, by the field: a number, a day as `2027-03-19`, one of the choices of a field by its name in the app, or what a record to be chosen is called on the page. */
export type Entered = Record<string, string | number | boolean | New>;
/** A record that is not there yet: it is made from the list in which it would be chosen. */
export class New {
  constructor(readonly object: string, readonly name: string, readonly values: Entered) {}
}
/** What a page has to say, by the field: money and days as the story has them, a choice by its name in the app, a quantity with its unit. What is given as `as('…')` stands there in these words. */
export type Said = Record<string, string | number | boolean | Quantity | Literally | null>;
export class Quantity {
  constructor(readonly amount: string, readonly unit: string) {}
}
class Literally {
  constructor(readonly text: string) {}
}
/** A quantity as the page writes it: `40` or `37.8`, and its unit. */
export const pieces = (amount: string | number) => new Quantity(String(amount), PIECE);
export const metres = (amount: string | number) => new Quantity(String(amount), METRE);
export const boxes = (amount: string | number) => new Quantity(String(amount), BOX);
export const as = (text: string | number) => new Literally(String(text));

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** This text as a whole word, so that `DESK` is not `DESKS` and `6` not `16`. */
export const whole = (text: string) => new RegExp(`(?<![\\w.,-])${escaped(text)}(?![\\w-]|[.,]\\w)`);
export const tidy = (text: string) => text.replace(/[\s\u00a0]+/g, ' ').trim();
/** The name in the heading of a column, without the star of what is asked for and the place that it has in the order of the list. */
const heading = (text: string) => tidy(text).replace(/ ?(\*|(?<= )\d)$/, '');
/** What a record or a person is called beside its picture, which has the first letters of the name. */
const withoutInitials = (text: string) => text.replace(/^([A-Z]{1,2}) (?=(\S))/, (all, letters: string, first: string) => (letters[0] === first.toUpperCase() ? '' : all));
/** A sentence of the app with its {{places}}: whatever stands there, or what is given for one of them. */
const sentence = (text: string, places: Record<string, string> = {}) =>
  new RegExp(text.split(/\{\{\s*([\w.]+)\s*\}\}/).map((part, i) => (i % 2 ? (places[part.replace(/^(record|result)\./, '')] === undefined ? '.+?' : escaped(places[part.replace(/^(record|result)\./, '')])) : escaped(part))).join(''));

/** One person at one screen. What this does is what a person does with a mouse and a keyboard, and everything is found by what it is called on the page, in the language of the run. */
export class Desk {
  constructor(
    readonly page: Page,
    readonly words: Words,
    readonly screen: Screen,
  ) {}

  get isPhone() {
    return this.screen === 'phone';
  }
  get main() {
    return this.page.getByRole('main');
  }
  /** The window that was opened last. The calendar of a field for days is none: it has no heading. */
  get window() {
    return this.page.getByRole('dialog').or(this.page.getByRole('alertdialog')).filter({ has: this.page.getByRole('heading') }).last();
  }
  button(name: string, scope: Page | Locator = this.page) {
    return scope.getByRole('button', { name, exact: true });
  }
  platform(key: string) {
    return this.words.platform(key);
  }

  // ---- How this language writes it ----

  /** A day as the fields of a form show it and take it. */
  typedDay(iso: string) {
    const [year, month, day] = iso.split('-');
    return this.words.language === 'en' ? `${month}/${day}/${year}` : `${year}/${month}/${day}`;
  }
  /** A day as a page shows it. */
  day(iso: string) {
    return new Intl.DateTimeFormat(this.words.language === 'en' ? 'en-US' : 'zh-CN', { dateStyle: this.words.language === 'en' ? 'medium' : 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  }
  money(amount: number) {
    return `${this.words.language === 'en' ? '$' : 'US$'}${Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.replace(/^/, amount < 0 ? '-' : '');
  }
  /** A day of this year in a list, which leaves the year out. */
  shortDay(iso: string) {
    return new Intl.DateTimeFormat(this.words.language === 'en' ? 'en-US' : 'zh-CN', this.words.language === 'en' ? { month: 'short', day: 'numeric', timeZone: 'UTC' } : { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  }
  /** The value of a field in the words of the page. */
  written(object: string, field: string, value: Said[string], day = (iso: string) => this.day(iso)): string {
    if (value === null) return '—';
    if (value instanceof Literally) return value.text;
    if (value instanceof Quantity) return `${value.amount} ${this.words.unit(value.unit)}`;
    if (typeof value === 'boolean') return this.platform(value ? 'common.yes' : 'common.no');
    if (field === 'unit') return this.words.unit(String(value));
    const type = this.words.typeOf(object, field);
    if (typeof value === 'number') return type === 'currency' ? this.money(value) : type === 'percent' ? `${value.toFixed(2)}%` : value.toLocaleString('en-US', { maximumFractionDigits: 5 });
    if (type === 'date') return day(value);
    return type === 'select' ? this.words.option(object, field, value) : value;
  }

  // ---- The menu and the lists ----

  /** Signs in and goes to HotERP. */
  async signIn(origin: string, email: string, password: string) {
    const { page } = this;
    await page.goto(`${origin}/_console/`);
    await page.getByRole('textbox', { name: this.platform('auth.login.emailLabel') }).fill(email);
    await page.getByRole('textbox', { name: this.platform('auth.login.passwordLabel') }).fill(password);
    await this.button(this.platform('auth.login.submitButton')).click();
    // The console loads itself again once somebody has signed in.
    await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
    await expect(page.getByRole('textbox', { name: this.platform('auth.login.passwordLabel') })).toBeHidden();
    // It begins at the platform's home, or in HotERP on a phone and for somebody who was there last. Which of the two is known a moment later.
    // On a computer the home has the apps in its menu. In HotERP the name at the top left is that of the open module, so the address says where this is.
    const apps = this.isPhone ? this.main : this.menu.entries.getByRole('list', { name: this.platform('workbench.dock.label'), exact: true });
    const link = apps.getByRole('link', { name: this.words.app.apps[0].label, exact: true });
    const isThere = () => /\/apps\/[^/]*hoterp(\/|$)/.test(new URL(page.url()).pathname);
    await expect.poll(async () => isThere() || (await link.isVisible()), { message: 'HotERP is open or offered', timeout: 30_000 }).toBe(true);
    if (!isThere()) await link.click();
    // HotERP opens a page of its own. A module that is picked before that would be left again.
    if (!this.isPhone) await expect(page).toHaveURL(/\/apps\/[^/]*hoterp\/./);
  }

  /** The menu: the entries of the open module, the button with its name, and the list of the modules that this button opens. */
  private get menu() {
    const { page } = this;
    return {
      entries: page.getByRole('navigation', { name: this.platform('console.nav.menuLabel') }),
      trigger: this.isPhone ? page.getByTestId('app-switcher-trigger').filter({ visible: true }) : page.getByTestId('sidebar-app-menu-trigger'),
      modules: page.getByTestId(this.isPhone ? 'app-switcher-sheet' : 'sidebar-app-menu'),
      back: page.getByRole('link', { name: this.platform('layout.appSwitcher.backToAppHome') }),
    };
  }
  /** An entry of the open module, or a group of entries, which is a button. */
  private entry(id: string) {
    const { entries } = this.menu, name = this.words.menu(id);
    return entries.getByRole('link', { name, exact: true }).or(entries.getByRole('button', { name, exact: true }));
  }
  /** Goes to where the menu is. On a phone a record leads to its list, and the list to the menu. */
  private async toMenu() {
    const { trigger, back } = this.menu;
    if (this.isPhone) {
      const leading = this.page.getByTestId('record-page-leading');
      const toList = leading.getByRole('link').or(leading.getByRole('button')).first();
      if (await toList.isVisible()) await toList.click({ timeout: 2_000 });
      if (!(await trigger.isVisible())) await expect(back).toBeVisible({ timeout: 5_000 });
      if (await back.isVisible()) await back.click({ timeout: 2_000 });
    }
    await expect(trigger).toBeVisible({ timeout: 5_000 });
  }
  private async toModule(module: string) {
    const { trigger, modules } = this.menu, name = this.words.menu(module);
    if ((await trigger.innerText()).includes(name)) return;
    if (!(await modules.isVisible())) await trigger.click({ timeout: 2_000 });
    await modules.getByTitle(name, { exact: true }).click({ timeout: 2_000 });
    await expect(modules).toBeHidden({ timeout: 5_000 });
    await expect(trigger).toContainText(name, { timeout: 5_000 });
  }

  /** Opens an entry of a module, by the menu. */
  async open(module: string, entry: string, group?: string) {
    const { page } = this;
    await this.closeWindows();
    const chosen = this.entry(entry).first();
    await expect(async () => {
      await this.toMenu();
      await this.toModule(module);
      if (group && !(await chosen.isVisible())) await this.entry(group).click({ timeout: 2_000 });
      await expect(chosen).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 45_000 });
    const before = page.url();
    const to = await chosen.getAttribute('href'); // an entry that asks for something has none
    await chosen.click();
    // This is how the console works, and no fault: an entry is a link, and one that leads to where somebody is already changes nothing. An open list is read anew after what is done in the same browser, and not after what
    // others do or a job does. Whoever wants to see that loads the page again. On a phone the way to the menu has left the list.
    if (!this.isPhone && to && new URL(before).pathname === new URL(to, before).pathname) await page.reload();
  }
  /** The menu does not offer this entry to this person: the module has none of this name, or is not offered itself, because nothing in it is theirs. ⚠ See `expectNotOffered`, which makes sure of the names. */
  async hasNoEntry(module: string, entry: string, group?: string) {
    await this.closeWindows();
    const { entries, trigger, modules } = this.menu;
    const offered = modules.getByTitle(this.words.menu(module), { exact: true });
    await expect(async () => {
      await this.toMenu();
      if (!(await modules.isVisible())) await trigger.click({ timeout: 2_000 });
      // Everybody has this one: the list is there.
      await expect(modules.getByTitle(this.words.menu('stock'), { exact: true })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 45_000 });
    const isOffered = Boolean(await offered.count());
    await this.page.keyboard.press('Escape');
    await expect(modules).toBeHidden();
    if (!isOffered) return;
    await expect(async () => {
      await this.toMenu();
      await this.toModule(module);
      await expect(entries.getByRole('link').first()).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 45_000 });
    const heading = group && this.entry(group);
    if (heading && (await heading.count()) && (await heading.getAttribute('aria-expanded')) !== 'true') {
      await heading.click();
      await expect(heading).toHaveAttribute('aria-expanded', 'true');
      await expect(entries.getByRole('link').first()).toBeVisible();
    }
    await expect(this.entry(entry)).toHaveCount(0);
  }

  /** Closes what is open over the page, and waits until no message covers it any more. */
  async closeWindows() {
    while (await this.window.isVisible()) {
      // This one: there can be another under it.
      const window = await this.window.elementHandle();
      await this.window.getByRole('button', { name: this.platform('common.close'), exact: true }).last().click();
      await window?.waitForElementState('hidden');
    }
    // ⚠ A fault of the console (#827, objectstack#46991; objectstack#45785 was the same on a record page): on a phone the menu of a list is still open when the window that came out of it is closed. Take this line away with the repair.
    if (this.isPhone && (await this.page.getByRole('menu').isVisible())) await this.page.keyboard.press('Escape');
    // Whoever has read a message closes it. It goes by itself too, after some seconds.
    for (const message of await this.page.locator('[data-sonner-toast]').getByRole('button', { name: this.platform('common.close') }).all()) await message.click({ timeout: 1_000 }).catch(() => undefined);
    await messagesGone(this.page);
  }

  /** The page of the open record: its number at the top. */
  get number() {
    return this.main.getByRole('heading', { level: 1 });
  }
  /** Chooses one of the lists of an object, by its name. */
  async view(object: string, view: string) {
    const name = this.words.view(object, view);
    const chosen = this.main.getByRole('button', { name: new RegExp(`^${escaped(name)}(\\s*[\\d,]+)?$`) }).first();
    // The first button of a list says which one it is.
    await expect(this.main.getByRole('button').first()).toBeVisible();
    if (await chosen.isVisible()) return;
    const names = [...Object.keys(this.words.viewsOf(object)), 'default'].map((one) => escaped(this.words.view(object, one)));
    await this.main.getByRole('button', { name: new RegExp(`^(${names.join('|')})(\\s*[\\d,]+)?$`) }).first().click();
    await this.page.getByRole('option', { name, exact: true }).or(this.page.getByRole('menuitem', { name, exact: true })).or(this.page.getByRole('menuitemradio', { name, exact: true })).or(this.page.getByRole('dialog').getByRole('button', { name, exact: true })).first().click();
    await expect(chosen).toBeVisible();
  }

  // ---- Forms ----

  /** Presses *New* above a list, fills in the form with its lines, and saves it. Answers the number of what was made. */
  async create(object: string, values: Entered, lineObject?: string, lines: Entered[] = []) {
    const { page, words } = this;
    await this.main.getByRole('button', { name: new RegExp(`^${escaped(this.platform('detail.new'))}\\s*(${escaped(words.object(object))})?$`) }).first().click();
    const form = page.getByRole('dialog').first();
    await expect(form.locator('form').first()).toBeVisible();
    await this.fill(form, object, values);
    for (const [i, line] of lines.entries()) await this.addLine(form, lineObject!, i, line);
    await this.button(this.platform('form.create'), form).click();
    await this.asPage();
    await this.isAt(object);
    return this.itsNumber();
  }
  /** Presses *Edit* on the open record and changes some fields, of the head and of its lines by their place. A line at a place after them is added. */
  async edit(object: string, values: Entered, lineObject?: string, lines: Record<number, Entered> = {}) {
    await this.press(this.platform('detail.edit'));
    const form = this.page.getByRole('dialog').first();
    await expect(form.locator('form').first()).toBeVisible();
    await this.fill(form, object, values);
    const there = lineObject ? await this.linesThere(form) : 0;
    for (const [place, line] of Object.entries(lines)) {
      if (Number(place) < there) await this.fillLine(this.linesIn(form).nth(Number(place)), lineObject!, line);
      else await this.addLine(form, lineObject!, Number(place), line);
    }
    await this.button(this.platform('form.update'), form).click();
    await expect(form).toBeHidden();
    await messagesGone(this.page);
  }
  /** What was measured and seen, check by check, on the page that *Fill In* opens. */
  async fillIn(checks: Entered[]) {
    await this.press(this.words.action('erp_inspection', 'erp_fill_in_inspection'));
    const lines = this.linesIn(this.main);
    await expect(lines).toHaveCount(checks.length);
    for (const [i, check] of checks.entries()) await this.fillLine(lines.nth(i), 'erp_inspection_check', check);
    await this.button(this.platform('common.save'), this.main).click();
    await this.isAt('erp_inspection');
  }
  async fill(scope: Locator, object: string, values: Entered) {
    for (const [field, value] of Object.entries(values)) await this.enter(this.control(scope, this.words.field(object, field)), object, field, value);
  }
  /** Whatever takes the value of a field: all kinds of them are named by its label. */
  control(scope: Locator, label: string) {
    const name = new RegExp(`^${escaped(label)}(\\s*\\*)?$`);
    return (['combobox', 'spinbutton', 'textbox', 'checkbox', 'switch', 'button'] as const).map((role) => scope.getByRole(role, { name })).reduce((all, one) => all.or(one)).first();
  }
  private async enter(control: Locator, object: string, field: string, value: Entered[string], choice = (one: string) => this.words.option(object, field, one)) {
    const { page, words } = this;
    await expect(control).toBeEnabled();
    const kind = await control.evaluate((element) => element.getAttribute('role') ?? (element.tagName === 'BUTTON' ? 'button' : (element as HTMLInputElement).type === 'checkbox' ? 'checkbox' : 'typed'));
    if (value instanceof New) {
      await control.click();
      await page.getByPlaceholder(this.platform('table.search')).last().fill(value.name);
      await this.button(this.platform('lookup.createNamed').replace('{{name}}', value.name)).click();
      const form = page.getByRole('dialog', { name: words.object(value.object) });
      await this.fill(form, value.object, value.values);
      await this.button(this.platform('form.create'), form).click();
      await expect(form).toBeHidden();
      return expect(control).toHaveText(value.name);
    }
    if (typeof value === 'boolean') {
      if ((await control.isChecked()) !== value) await control.click();
      return expect(control).toBeChecked({ checked: value });
    }
    if (kind === 'combobox') {
      const name = choice(String(value));
      await control.click();
      await page.getByRole('option', { name, exact: true }).click();
      return expect(control).toContainText(name);
    }
    if (kind === 'button') {
      const option = page.getByRole('option', { name: whole(String(value)) });
      await control.click();
      // The long list of units begins elsewhere.
      if (field === 'unit') await page.keyboard.type(String(value));
      await option.first().click();
      return expect(option).toHaveCount(0);
    }
    const isDay = typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value);
    // In a line it is the browser's own field for days, where a day is picked rather than typed.
    if (isDay && (await control.getAttribute('type')) === 'date') {
      await control.fill(value);
      return expect(control).toHaveValue(value);
    }
    const typed = isDay ? this.typedDay(value) : String(value);
    await control.click();
    await control.press('ControlOrMeta+a');
    await control.pressSequentially(typed);
    await control.press('Tab');
    return expect(control).toHaveValue(typed);
  }

  /** The lines that are being entered in a form. */
  linesIn(form: Locator) {
    const { page } = this;
    return form.getByRole('row').filter({ has: page.getByRole('cell') }).filter({ has: page.getByRole('spinbutton').or(page.getByRole('textbox')).or(page.getByRole('combobox')) });
  }
  /** How many lines the form has. They come after the form itself, and here there is always one. */
  private async linesThere(form: Locator) {
    await expect(this.linesIn(form).first()).toBeVisible();
    return this.linesIn(form).count();
  }
  async addLine(form: Locator, object: string, place: number, values: Entered) {
    await this.button(this.platform('fields.grid.addLine'), form).click();
    const lines = this.linesIn(form);
    await expect(lines).toHaveCount(place + 1);
    await this.fillLine(lines.nth(place), object, values);
  }
  /** Fills in the cells of a line that stand under the names of these fields. What has no column is behind the button that opens the whole line. */
  async fillLine(line: Locator, object: string, values: Entered) {
    const headings = line.locator('xpath=ancestor::table[1]').getByRole('columnheader');
    await expect(headings.nth(1)).toBeVisible();
    const names = (await headings.allInnerTexts()).map(heading);
    const hasColumn = (field: string) => names.includes(this.words.field(object, field));
    for (const [field, value] of Object.entries(values)) {
      if (!hasColumn(field)) continue;
      const cell = line.getByRole('cell').nth(names.indexOf(this.words.field(object, field)));
      const control = cell.getByRole('combobox').or(cell.getByRole('spinbutton')).or(cell.getByRole('textbox')).or(cell.getByRole('checkbox')).or(cell.getByRole('button')).first();
      await this.enter(control, object, field, value);
    }
    const others = Object.fromEntries(Object.entries(values).filter(([field]) => !hasColumn(field)));
    if (!Object.keys(others).length) return;
    await this.button(this.platform('fields.grid.openRow'), line).click();
    const apply = this.button(this.platform('form.masterDetail.applyRow'));
    await this.fill(this.window, object, others);
    await apply.click();
    await expect(apply).toBeHidden();
  }

  // ---- Records ----

  /** The buttons of the open record. ⚠ In Chinese a part of the page can be called as one of them is, as 发货 on an order, and that is a button too. */
  private get buttons() {
    return this.page.getByRole('toolbar', { name: this.platform('detail.pageHeaderActions') });
  }
  /**
   * Presses a button of the open record, once. Those that do not fit on the page are in its menu with the three dots. As `press` of test/browser: the star comes with the record and its buttons, a menu that was open before
   * is closed, and where the button stands is looked at until it can be pressed there.
   */
  async press(name: string) {
    const { page } = this;
    const button = this.button(name, this.buttons).first();
    const entry = page.getByRole('menuitem', { name, exact: true });
    const menu = page.getByRole('menu');
    await expect(async () => {
      if ((await menu.isVisible()) && !(await entry.isVisible())) await page.keyboard.press('Escape');
      if (await entry.isVisible()) return;
      await expect(this.button(this.platform('detail.addToFavorites'))).toBeVisible({ timeout: 2_000 });
      if (!(await button.isVisible())) await this.button(this.platform('detail.moreActions'), this.main).first().click({ timeout: 2_000 });
      await button.or(entry).click({ trial: true, timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await button.or(entry).click();
  }
  /** This person has no such button on the open record, neither on the page nor in the menu with the three dots. */
  async hasNoButton(object: string, action: string) {
    const name = this.words.action(object, action);
    // The star comes together with the record and its own buttons.
    await expect(this.button(this.platform('detail.addToFavorites'))).toBeVisible();
    await expect(this.button(name, this.buttons)).toHaveCount(0);
    const menu = this.page.getByRole('menu');
    await this.button(this.platform('detail.moreActions'), this.main).first().click();
    await expect(menu.getByRole('menuitem').first()).toBeVisible();
    await expect(menu.getByRole('menuitem', { name, exact: true })).toHaveCount(0);
    await this.page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }
  /** Presses a button of HotERP on the open record, answers the window that asks once more, and waits until the page says that it is done. */
  async act(object: string, action: string, { asked = {}, says = ['successMessage'] }: { asked?: Entered; says?: string[] } = {}) {
    const name = this.words.action(object, action);
    await this.press(name);
    await this.answer(object, action, asked);
    const said = this.page.getByText(sentence(this.words.actionText(object, action, ...says))).first();
    await expect(said).toBeVisible();
    return tidy(await said.innerText());
  }
  /** Presses a button that is refused, and reads why: the refusal with this code and the reasons under it. {{Places}} are read only when they are given. */
  async refused(object: string, action: string, code: string, { reasons = [], isReasonAlone = false, places, asked = {} }: { reasons?: string[]; isReasonAlone?: boolean; places?: Record<string, string>; asked?: Entered } = {}, press = () => this.press(this.words.action(object, action))) {
    await press();
    await this.fillAsked(this.window, object, action, asked);
    await this.submit(object, action);
    for (const path of [...(isReasonAlone ? [] : [['message']]), ...reasons.map((reason) => ['reasons', reason, 'message'])]) await expect(this.page.getByText(sentence(this.words.actionText(object, action, 'refusals', code, ...path), places)).first()).toBeVisible();
    await this.closeWindows();
  }
  /** Presses a button that answers with a window, which stays open to be read. */
  async shows(object: string, action: string, asked: Entered = {}, press = () => this.press(this.words.action(object, action))) {
    await press();
    await this.fillAsked(this.window, object, action, asked);
    await this.submit(object, action);
    await expect(this.window.getByRole('heading', { name: this.words.actionText(object, action, 'resultDialog', 'title'), exact: true })).toBeVisible();
  }
  /** A table in the window that a button shows, by its path there: each row by the paths of the columns. */
  async shownRows(object: string, action: string, path: string) {
    const { title, columns } = this.words.shownTable(object, action, path);
    const table = title ? this.window.getByText(title, { exact: true }).first().locator('xpath=following::table[1]') : this.window.getByRole('table').first();
    await expect.poll(async () => (await table.getByRole('columnheader').allInnerTexts()).map(tidy), `${path} of ${action}`).toEqual(Object.values(columns));
    const rows = await table.getByRole('row').evaluateAll((all) => all.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.innerText)));
    return rows.filter((cells) => cells.length).map((cells) => Object.fromEntries(Object.keys(columns).map((column, i) => [column, tidy(cells[i])])));
  }
  /** Presses a button that makes a document of another kind and opens it. Answers its number. */
  async makes(made: string, object: string, action: string, how: { asked?: Entered; says?: string[] } = {}) {
    const before = await this.number.innerText();
    await this.act(object, action, how);
    return this.next(made, before);
  }
  /** Presses *Bill* or *Credit* on an order, which makes one draft and opens it. Answers its number. */
  async drafts(made: string, object: string, action: string) {
    const before = await this.number.innerText();
    await this.shows(object, action);
    await this.isAt(made);
    await this.closeWindows(); // the page behind it is not to be read before
    return this.next(made, before);
  }
  /** The number of the document that opens after this one. For a moment the old one still stands at its address. */
  private async next(made: string, before: string) {
    await this.isAt(made);
    await expect(this.number).not.toHaveText(before, { useInnerText: true });
    return this.itsNumber();
  }
  /** What was opened is a page of its own, or lies beside its list and is made one. */
  private async asPage() {
    const beside = this.button(this.platform('console.objectView.expandToPage'));
    await expect(async () => {
      if (await beside.isVisible()) await beside.click({ timeout: 2_000 });
      await expect(this.page).toHaveURL(/\/record\//, { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  }
  /** On a phone, *Refresh* in the menu of the open record. */
  async refresh() {
    await this.button(this.platform('detail.moreActions')).filter({ visible: true }).first().click();
    await this.page.getByRole('menuitem', { name: this.platform('common.refresh'), exact: true }).click();
  }
  /** The page of a record of this kind has opened. */
  isAt(object: string) {
    return expect(this.page).toHaveURL(new RegExp(`/${object}/record/[^/?]+(\\?.*)?$`));
  }
  /** The number of the open document. Until it has come, its kind and an id stand there. */
  async itsNumber() {
    await expect(this.number).toHaveText(/^\s*\S+-\d\d\S*\s*$/);
    return tidy(await this.number.innerText());
  }
  /** What a button asks before it does something. */
  async answer(object: string, action: string, asked: Entered = {}) {
    await this.fillAsked(this.window, object, action, asked);
    if (await this.submit(object, action)) await expect(this.window).toBeHidden();
  }
  /** Presses the button of the window that asks, if there is one. */
  private async submit(object: string, action: string) {
    const { confirmText, params, submitText } = this.words.actionOf(object, action);
    if (!confirmText && !params?.length) return false;
    const name = submitText ? this.words.actionText(object, action, 'submitText') : params?.length ? this.platform('actionDialog.confirm') : this.words.action(object, action);
    await this.button(name, this.window).last().click();
    return true;
  }

  private async fillAsked(window: Locator, object: string, action: string, asked: Entered) {
    for (const [name, value] of Object.entries(asked)) await this.enter(this.control(window, this.words.parameter(object, action, name)), object, name, value, (one) => this.words.choice(object, action, name, one));
  }

  /** What stands in the parts of these rows, as the name and the value of a field, or the cells of a table. Yes and no are a box with a tick or without one. */
  private async textsIn(rows: Locator) {
    const all = await rows.evaluateAll(
      (elements, says) => elements.map((row) => ([...row.children] as HTMLElement[]).map((part) => says[part.querySelector('[role=checkbox]')?.getAttribute('aria-checked') ?? ''] ?? part.innerText)),
      { true: this.platform('common.yes'), false: this.platform('common.no') } as Record<string, string>,
    );
    return all.map((parts) => parts.map(tidy));
  }
  /** The values of these fields on the open record, each beside its name. */
  async reads(object: string, said: Said, { timeout = 30_000 } = {}) {
    const rows = this.main.locator('[data-detail-field-row]').filter({ visible: true });
    const wanted = Object.fromEntries(Object.entries(said).map(([field, value]) => [this.words.field(object, field), this.written(object, field, value)]));
    const found = async () => {
      const all = await this.textsIn(rows);
      const byName = Object.fromEntries(all);
      const title = this.words.titleOf(object);
      if (title in said) byName[this.words.field(object, title)] ??= tidy(await this.number.innerText());
      // What is empty is not there before somebody asks for it.
      return Object.fromEntries(Object.entries(wanted).map(([name, value]) => [name, byName[name] ?? (value === '—' ? '—' : 'not on the page')]));
    };
    await expect.poll(found, { message: `${object} on the page`, timeout }).toEqual(wanted);
  }

  // ---- Rows: of a list, or the lines of the open record ----

  private cards(scope: Locator = this.main) {
    return scope.getByTestId('grid-mobile-card');
  }
  /** On a phone, opens the card that says all of this, where the card does not say the name of its record. */
  async openCard(...says: string[]) {
    const [card, ...others] = await says.reduce((cards, text) => cards.filter({ hasText: whole(text) }), this.cards()).all();
    expect(card, says.join(', ')).toBeDefined();
    expect(others, `more cards of ${says.join(', ')}`).toEqual([]);
    await card.click();
  }
  /** The row of a list with this text, or the one at this place. On a phone it is a card. ⛔ A text that two rows have is not enough, and no first one of them is taken: whoever reads or presses there is told. */
  row(which: string | number, scope: Locator = this.main) {
    if (this.isPhone) {
      const cards = this.cards(scope);
      return typeof which === 'number' ? cards.nth(which - 1) : cards.filter({ has: this.page.getByText(whole(which)) });
    }
    const rows = scope.getByRole('row').filter({ has: this.page.getByRole('cell').or(this.page.getByRole('gridcell')) });
    return typeof which === 'number' ? rows.nth(which - 1) : rows.filter({ has: this.page.getByText(which, { exact: true }) });
  }
  /** What stands over the lines of a document on its page, and around it whatever has no other list in it. A list that has not come yet is so not taken for the next one. */
  private partOf(object: string) {
    const document = /\/([^/]+)\/record\//.exec(this.page.url())![1];
    const title = this.words.listOn(document, object);
    const heads = this.main.locator('[data-related-list-head]');
    return (title ? heads.filter({ has: this.page.getByText(title, { exact: true }) }) : heads.first()).locator('xpath=ancestor::*[count(descendant::*[@data-related-list-head]) = 1]');
  }
  /** On a phone, the card of a line on the page of its document, where the lines stand under their name. */
  private lineCard(object: string, which: string | number) {
    const cards = this.partOf(object).locator('xpath=self::*[descendant::*[@role="list"]]').last().getByRole('listitem');
    return typeof which === 'number' ? cards.nth(which - 1) : cards.filter({ has: this.page.getByText(which, { exact: true }) });
  }
  /** The open document has no lines of this kind: the list of them says so, and no other. */
  hasNoLines(object: string) {
    return expect(this.partOf(object).getByText(this.platform('detail.noRelatedRecords')).filter({ visible: true })).toHaveCount(1);
  }
  /** What a row says under the names of these fields. A phone shows only the first of them, so there the record of the row is opened, read, and left again. */
  async rowReads(object: string, which: string | number, said: Said, { timeout = 30_000 } = {}) {
    if (this.isPhone) {
      const back = this.page.url();
      if (/\/record\//.test(back)) await this.lineCard(object, which).getByRole('heading').getByRole('link').click();
      else await this.row(which).click();
      await this.isAt(object);
      await this.reads(object, said, { timeout });
      await this.page.goBack();
      await expect(this.page).toHaveURL(back);
      return;
    }
    const names = Object.fromEntries(Object.keys(said).map((field) => [field, this.words.field(object, field)]));
    const table = this.page.getByRole('table').or(this.page.getByRole('grid')).filter({ has: this.page.getByRole('columnheader', { name: new RegExp(`^${escaped(Object.values(names)[0])}( \\d)?$`) }) });
    const wanted = Object.fromEntries(Object.entries(said).map(([field, value]) => [names[field], this.written(object, field, value, (iso) => this.shortDay(iso))]));
    const found = async () => {
      if ((await table.count()) > 1) return { [names[Object.keys(said)[0]]]: 'a column of several tables' };
      const headings = (await table.getByRole('columnheader').allInnerTexts()).map(heading);
      const [texts = [], ...others] = await this.textsIn(this.row(which, table));
      if (others.length) return { [String(which)]: `in ${others.length + 1} rows` };
      return Object.fromEntries(Object.keys(wanted).map((name) => [name, headings.includes(name) ? withoutInitials(texts[headings.indexOf(name)] ?? 'no such row') : 'no such column']));
    };
    await expect.poll(found, { message: `${object}, ${which}`, timeout }).toEqual(wanted);
  }
  /** Opens the record of a row, by the link that has its name. */
  async openRow(which: string | number) {
    const row = this.row(which);
    await expect(row).toHaveCount(1); // two rows would each have a first link
    if (this.isPhone) await row.click();
    else await row.getByRole('link').first().click();
    await this.asPage();
    await expect(this.number).toBeVisible();
  }

  /** The rows of a report as they stand there. On a phone they are a list. */
  async reportTexts() {
    return (await this.main.getByRole(this.isPhone ? 'listitem' : 'row').allInnerTexts()).map(tidy);
  }
  /** The same, each by its name and its figures: on a phone every figure has the name of its column beside it. */
  async reportRows() {
    return (await this.reportTexts()).map((text) => text.split(' ').filter((part, i) => i === 0 || /\d/.test(part)).join(' '));
  }

  /** Ticks these rows of a list and presses a button for all of them, and answers what it asks. A phone has the ticks after *Select* in the menu of the list. */
  async forTicked(object: string, action: string, rows: string[], asked: Entered = {}) {
    if (this.isPhone) {
      await this.pressAbove(this.platform('console.objectView.select'));
      for (const row of rows) await this.row(row).click();
    } else {
      for (const row of rows) await this.row(row).getByRole('checkbox', { name: this.platform('table.selectRow') }).click();
    }
    await this.button(this.words.action(object, action), this.page.getByRole('region', { name: this.platform('grid.bulkActions') })).click();
    await this.fillAsked(this.window, object, action, asked);
    // It asks once more when several rows are ticked.
    if (rows.length > 1 && this.words.actionOf(object, action).params?.length) await this.button(this.platform('grid.bulk.next'), this.window).click();
    if (rows.length > 1) await this.button(this.platform('grid.bulk.run'), this.window).click();
  }
  /** How many records the list says that it has. */
  async counts(object: string, view: string, count: number) {
    await expect(this.main.getByRole('button', { name: `${this.words.view(object, view)} ${count}`, exact: true })).toBeVisible();
  }
  /** Goes to an entry of the menu, and opens the record with this number or name. */
  async find(module: string, entry: string, which: string) {
    await this.open(module, entry);
    await this.openRow(which);
    await expect(this.number).toBeVisible();
  }

  /** Presses a button in the menu of a row, which comes when the mouse is on it. */
  async pressInRow(object: string, action: string, which: string | number) {
    const row = this.row(which);
    if (!this.isPhone) await row.hover();
    await row.getByTestId('row-action-trigger').click();
    await this.page.getByRole('menuitem', { name: this.words.action(object, action), exact: true }).click();
  }
  /** Presses a button above a list. On a phone it may stand in the menu with the three dots. */
  pressInList(object: string, action: string) {
    return this.pressAbove(this.words.action(object, action));
  }
  private async pressAbove(name: string) {
    const button = this.button(name, this.main).filter({ visible: true }).first();
    const entry = this.page.getByRole('menuitem', { name, exact: true });
    const menu = this.page.getByRole('menu');
    await expect(async () => {
      // The buttons come after the list. A menu that was opened before does not have them, and behind an open menu no button is found.
      if ((await menu.isVisible()) && !(await entry.isVisible())) await this.page.keyboard.press('Escape');
      const isThere = await button.or(entry).first().waitFor({ timeout: 4_000 }).then(() => true, () => false);
      if (!isThere) await this.button(this.platform('detail.moreActions')).filter({ visible: true }).first().click({ timeout: 2_000 });
      await button.or(entry).first().click({ trial: true, timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await button.or(entry).first().click();
  }
  /** The numbers of the documents that a button made, out of the table in its window, by what else their rows say. */
  async madeDocuments(object: string, action: string, rows: string[]) {
    await expect(this.window.getByRole('heading', { name: this.words.actionText(object, action, 'resultDialog', 'title') })).toBeVisible();
    const found = this.window.getByRole('row').filter({ has: this.page.getByRole('cell') });
    await expect(found).toHaveCount(rows.length);
    const numbers: string[] = [];
    for (const row of rows) numbers.push(tidy(await found.filter({ has: this.page.getByText(whole(row)) }).getByRole('cell').first().innerText()));
    return numbers;
  }
}
