import { defineStack } from '@objectstack/spec';
import * as objects from './src/objects';
import * as views from './src/views';
import * as actions from './src/actions';
import * as hooks from './src/hooks';
import * as jobs from './src/jobs';
import * as flows from './src/flows';
import * as dashboards from './src/dashboards';
import * as reports from './src/reports';
import * as pages from './src/pages';
import * as books from './src/books';
import * as apps from './src/apps';
import * as skills from './src/skills';
import * as picklists from './src/picklists';
import { capabilities, permissionSets, positions } from './src/security';
import * as datasets from './src/datasets';
import * as mappings from './src/mappings/index.js';
// Sample rows, knowledge sources and translations are not directories
// `objectstack generate` writes into; their barrels are read the same way.
import * as data from './src/data/index.js';
import * as knowledge from './src/knowledge/index.js';
import * as translations from './src/translations/index.js';
import { VERSION } from './src/logic/version.js';

// Every value a barrel exports, as the list a stack key takes: typed by what
// the barrel exports, and an empty list while it exports nothing yet.
const exportsOf = <M extends object>(barrel: M): M[keyof M][] => Object.values(barrel);

// This file is a MODULE, and the whole module is the stack: the default
// export below is the base, and every NAMED export is merged onto it as a
// top-level stack key under its own name. A helper exported from here is
// therefore read as a stack key and the build refuses it — keep helpers in a
// sibling module and import them. Only names the stack schema declares
// (onEnable, functions, the collections) belong here as named exports.
export default defineStack({
  manifest: {
    id: 'app.objectstack.hoterp',
    namespace: 'erp',
    version: VERSION,
    type: 'app',
    name: 'HotERP',
    // Protocol compatibility range: the metadata-protocol major this app is
    // authored against. The runtime checks it before it loads anything, so a
    // runtime outside the range refuses this app at the boundary with the exact
    // migration command instead of crashing later. Scaffolding stamped it to
    // match the ObjectStack version you installed — change it when you
    // deliberately move to a new protocol major, not to silence a mismatch.
    // Guide: https://objectstack.ai/docs/upgrading
    engines: { protocol: '^19' },
  },

  // `automation` backs flow execution and materializes any declarative
  // `connectors:` entry into a live, dispatchable connector at boot. A
  // connector executor you add to `plugins:` registers its provider factory
  // with it — without `automation` loaded it has nowhere to register and boot
  // fails, so keep this capability whenever `plugins:` lists a connector.
  //
  // `triggers` fires a flow that starts on a record change, the kind
  // `objectstack generate flow NAME` writes: without it this config stops
  // loading once it holds such a flow. It can go if this project will never
  // hold one.
  //
  // `approvals` is what the Workbench's approvals menu and a flow's approval step read.
  //
  // `audit` keeps who changed what, in master data as in documents.
  requires: ['automation', 'triggers', 'approvals', 'audit'],

  // No `plugins:` yet, on purpose. A plugin is code, and code is the one thing
  // a template install cannot copy: an app with an entry in `plugins:` installs
  // only as a managed package, never as an editable copy (`installModes:
  // ['unmanaged']`, how a marketplace trial is installed). So the scaffold adds
  // none until the app needs one.
  //
  // To call an external system from a flow as pure metadata, add a
  // `connectors:` entry naming `provider: 'rest' | 'openapi' | 'mcp'`, install
  // that provider's package (`@objectstack/connector-rest`, `-openapi`, `-mcp`)
  // and list its executor here, e.g. `plugins: [new ConnectorRestPlugin()]`.
  // Security: a declarative `mcp` stdio transport spawns a local process from
  // metadata, so it is denied by default — opt in per host with
  // `new ConnectorMcpPlugin({ declarativeStdio: ['<trusted-command>'] })`.
  // Authoring guide: https://objectstack.ai/docs/automation/connectors

  // Every directory `objectstack generate` writes into is wired here: its
  // index.ts exports what the directory holds, and each list below hands
  // those exports to the stack. `objectstack generate view NAME` adds a file
  // and one export line, and the view is part of this stack with no edit to
  // this file. A directory that is not wired here is never loaded, and
  // `objectstack validate` neither counts nor checks what it holds.
  objects: exportsOf(objects),
  views: exportsOf(views),
  actions: exportsOf(actions),
  hooks: exportsOf(hooks),
  jobs: exportsOf(jobs),
  flows: exportsOf(flows),
  dashboards: exportsOf(dashboards),
  reports: exportsOf(reports),
  pages: exportsOf(pages),
  books: exportsOf(books),
  apps: exportsOf(apps),
  skills: exportsOf(skills),
  picklists: exportsOf(picklists),
  capabilities: exportsOf(capabilities),
  permissions: exportsOf(permissionSets),
  positions: exportsOf(positions),
  datasets: exportsOf(datasets),
  mappings: exportsOf(mappings),

  // The demo company (src/data/): each boot inserts a row that is missing and
  // leaves one that exists as it is. Every file there holds a list of seeds.
  // Only the development server loads them, and only it creates the people
  // below, whom the demo company's warehouses name as their keepers. They sign
  // in with the password of the development administrator.
  data: exportsOf(data).flat(),
  demoStaff: [
    { name: 'Dana Whitfield', email: 'dana.whitfield@example.com', position: 'erp_stock_manager' },
    { name: 'Marcus Reyes', email: 'marcus.reyes@example.com', position: 'erp_stock_clerk' },
    { name: 'Priya Nair', email: 'priya.nair@example.com', position: 'erp_master_data' },
    { name: 'Owen Castellano', email: 'owen.castellano@example.com', position: 'erp_sales' },
    { name: 'Greta Lindholm', email: 'greta.lindholm@example.com', position: 'erp_purchasing' },
    { name: 'Edith Varga', email: 'edith.varga@example.com', position: 'erp_accounts_manager' },
    { name: 'Hanna Brandt', email: 'hanna.brandt@example.com', position: 'erp_production' },
    { name: 'Tom Alder', email: 'tom.alder@example.com', position: 'erp_shop_floor' },
    { name: 'Ingrid Solberg', email: 'ingrid.solberg@example.com', position: 'erp_quality_manager' },
  ],

  // Knowledge sources (src/knowledge/). One needs no entry in `requires`: the
  // source itself brings the knowledge service, which serves it only once an
  // embedder provider is saved in Settings and the server restarted. Until
  // then the source is held, and nothing is indexed or sent anywhere.
  knowledgeSources: Object.values(knowledge),

  // English is the source: labels are written in it. To add a language: a file in
  // src/translations/, its entry in the bundle there, and its tag here.
  i18n: {
    defaultLocale: 'en',
    supportedLocales: ['en', 'zh-Hans'],
    fallbackLocale: 'en',
    sourceLocale: 'en',
  },

  // The translations (src/translations/, one file per language, put into one
  // bundle): `objectstack generate` writes the source language only, so a
  // label it adds is untranslated until you add it to each language's file —
  // `pnpm i18n:check` lists what is missing.
  translations: Object.values(translations),
});
