import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BOX, METRE, PIECE } from '../company-data';

export type Language = 'en' | 'zh-Hans';
type Node = Record<string, any>;

/** The tree of texts, looked into by a path. A text that is not there is a fault of the app or of the step, never an empty one. */
const at = (tree: Node, path: string[], where: string): string => {
  const value = path.reduce<any>((node, key) => node?.[key], tree);
  const found = value?.source ?? value; // English with places to fill in
  if (typeof found !== 'string' || !found) throw new Error(`${where} has no text ${path.join('.')}`);
  return found;
};

/**
 * The texts that a person sees, in one language. Those of HotERP are read from the built app, English where they are written and Chinese from its translation, and those of the platform from its console: ⛔ none
 * but the three units is typed here, and one that has no Chinese is an error.
 */
export const readWords = async (artifact: string, language: Language) => {
  const app = JSON.parse(readFileSync(artifact, 'utf8')) as Node;
  const isEnglish = language === 'en';
  const translated = app.translations.find((bundle: Node) => bundle['zh-Hans'])['zh-Hans'] as Node;
  const named = (kind: string, name: string): Node => (app[kind] as Node[]).find((one) => one.name === name) ?? fail(`The app has no ${name} among its ${kind}`);
  const fail = (what: string): never => {
    throw new Error(what);
  };

  const assets = join(dirname(createRequire(createRequire(import.meta.url).resolve('@objectstack/cli/package.json')).resolve('@objectstack/console/package.json')), 'dist/assets');
  const file = readdirSync(assets).find((name) => name.startsWith(`i18n-locale-${language}-`)) ?? fail(`The console has no ${language}`);
  const [platform] = Object.values((await import(pathToFileURL(join(assets, file)).href)) as Node);

  const entries: Node = {};
  /** An entry without a name of its own is called as the object of its list. */
  const nameless: Record<string, string> = {};
  const enter = (entry: Node) => {
    entries[entry.id] = entry.label;
    if (!entry.label && entry.objectName) nameless[entry.id] = entry.objectName;
    for (const child of [...(entry.navigation ?? []), ...(entry.children ?? [])]) enter(child);
  };
  for (const area of app.apps[0].areas) enter(area);

  const actionOf = (object: string, action: string): Node => named('objects', object).actions?.find((one: Node) => one.name === action) ?? named('actions', action);
  const zhObject = (object: string) => translated.objects[object] ?? fail(`${object} has no translation`);
  /** Every text that is written in two languages at one place, as on a page, by its English. */
  const written = (scope: Node) => {
    const texts = new Map<string, string>();
    const look = (node: any) => {
      if (!node || typeof node !== 'object') return;
      if (typeof node.en === 'string' && typeof node['zh-Hans'] === 'string') texts.set(node.en, node['zh-Hans']);
      for (const child of Object.values(node)) look(child);
    };
    look(scope);
    return texts;
  };

  const words = {
    language,
    app,
    /** A module or an entry of the menu, by its id. */
    menu: (id: string): string => (nameless[id] ? words.object(nameless[id]) : isEnglish ? at(entries, [id], 'The menu') : at(translated.apps.erp_app.navigation, [id, 'label'], 'The Chinese menu')),
    object: (object: string): string => (isEnglish ? at(named('objects', object), ['label'], object) : at(zhObject(object), ['label'], object)),
    field: (object: string, field: string): string => (isEnglish ? at(named('objects', object).fields, [field, 'label'], object) : at(zhObject(object).fields, [field, 'label'], object)),
    /** The field that stands at the top of the page of a record. */
    titleOf: (object: string): string => named('objects', object).nameField,
    /** One of the choices of a field. */
    option: (object: string, field: string, value: string): string =>
      isEnglish
        ? at(named('objects', object).fields[field].options.find((one: Node) => one.value === value) ?? {}, ['label'], `${object}.${field}, ${value}`)
        : at(zhObject(object).fields, [field, 'options', value], object),
    optionsOf: (object: string, field: string): string[] => named('objects', object).fields[field].options.map((one: Node) => one.value),
    /** A button. */
    action: (object: string, action: string): string => (isEnglish ? at(actionOf(object, action), ['label'], action) : at(zhObject(object)._actions, [action, 'label'], object)),
    /** What a button asks for before it does something. */
    parameter: (object: string, action: string, name: string): string => {
      const asked = actionOf(object, action).params?.find((one: Node) => (one.name ?? one.field) === name) ?? fail(`${action} does not ask for ${name}`);
      if (asked.field && !asked.label) return words.field(asked.objectOverride ?? object, asked.field);
      return isEnglish ? at(asked, ['label'], `${action}, ${name}`) : at(zhObject(object)._actions[action].params, [name, 'label'], `${object}, ${action}`);
    },
    /** One of the choices that a button gives, its own or those of the field that it asks for. */
    choice: (object: string, action: string, name: string, value: string): string => {
      const asked = actionOf(object, action).params.find((one: Node) => (one.name ?? one.field) === name);
      if (!asked.options) return words.option(asked.objectOverride ?? object, asked.field ?? name, value);
      return isEnglish ? at(asked.options.find((one: Node) => one.value === value) ?? {}, ['label'], `${action}, ${name}, ${value}`) : at(zhObject(object)._actions[action].params, [name, 'options', value], `${object}, ${action}`);
    },
    /** One of the lists of an object, by its name. */
    view: (object: string, view = 'default'): string => {
      if (!isEnglish) return at(zhObject(object)._views, [view, 'label'], object);
      const lists = (app.views as Node[]).find(({ list }) => list?.data?.object === object) ?? fail(`${object} has no lists`);
      return at(view === 'default' ? lists.list : lists.listViews, view === 'default' ? ['label'] : [view, 'label'], object);
    },
    viewsOf: (object: string): Node => (app.views as Node[]).find(({ list }) => list?.data?.object === object)?.listViews ?? {},
    actionOf,
    /** What kind of field it is, by which the page writes its value. */
    typeOf: (object: string, field: string): string => (({ type, returnType }) => returnType ?? type)(named('objects', object).fields[field] ?? {}) ?? fail(`${object} has no field ${field}`),
    /** What a button says when it is done, or a refusal: the text with its {{places}}. */
    actionText: (object: string, action: string, ...path: string[]): string => (isEnglish ? at(actionOf(object, action), path, action) : at(zhObject(object)._actions[action], path, `${object}, ${action}`)),
    /** What an answer writes into its cells is in the language of the company, which is English in both runs, whoever reads it. */
    companyText: (object: string, action: string, key: string): string => at(actionOf(object, action), ['texts', key, 'message'], action),
    /** A table in the window that a button shows: what stands over it, if anything does, and its columns by their paths. */
    shownTable: (object: string, action: string, path: string): { title?: string; columns: Record<string, string> } => {
      const { label, columns } = actionOf(object, action).resultDialog.fields.find((one: Node) => one.path === path) ?? fail(`${action} does not show ${path}`);
      const chinese = isEnglish ? undefined : zhObject(object)._actions[action].resultDialog;
      return {
        title: label && (chinese ? at(chinese.fields, [path], action) : at({ label }, ['label'], action)),
        columns: Object.fromEntries(columns.map((one: Node) => [one.path, chinese ? at(chinese.columns[path], [one.path], action) : at(one, ['label'], action)])),
      };
    },
    /** A row of a file that was downloaded in this language, with the names and the choices of its fields in English. What has no Chinese name stays as it is, and passes for English. */
    inEnglish: (object: string, headings: string[], row: string[]): Record<string, string> => {
      const { fields } = named('objects', object);
      return Object.fromEntries(
        headings.map((heading, i) => {
          const field = Object.keys(fields).find((one) => zhObject(object).fields[one]?.label === heading);
          if (isEnglish || !field) return [heading, row[i]];
          const chosen = fields[field].options?.find(({ value }: Node) => zhObject(object).fields[field].options?.[value] === row[i]);
          return [fields[field].label, chosen?.label ?? row[i]];
        }),
      );
    },
    /** What a page or a window says in both languages at one place, by its English. */
    written: (scope: 'pages' | 'actions', name: string, english: string): string => {
      const chinese = written(named(scope, name)).get(english) ?? fail(`${name} does not say "${english}" in two languages`);
      return isEnglish ? english : chinese;
    },
    /** A text of the platform's console, by its key there. */
    platform: (key: string): string => at(platform as Node, key.split('.'), 'The console'),
    /** What stands over the list of these lines on the page of a document. A document whose page the app does not design has one list and names it itself. */
    listOn: (document: string, lines: string): string | undefined => {
      const found = (node: any): Node | undefined => {
        if (!node || typeof node !== 'object') return undefined;
        if (node.objectName === lines && node.title) return node.title;
        for (const child of Object.values(node)) { const title = found(child); if (title) return title; }
        return undefined;
      };
      const designed = (app.pages as Node[]).filter((one) => one.object === document && one.isDefault);
      return designed.length ? at(found(designed) ?? fail(`The page of ${document} has no list of ${lines}`), [language], document) : undefined;
    },
    /** The units of the story. Their names are the platform's, and no file has them alone. */
    unit: (code: string): string => (isEnglish ? { [PIECE]: 'piece', [METRE]: 'metre', [BOX]: 'box' } : { [PIECE]: '件', [METRE]: '米', [BOX]: '盒' })[code] ?? fail(`No unit ${code}`),
  };
  return words;
};
export type Words = Awaited<ReturnType<typeof readWords>>;
