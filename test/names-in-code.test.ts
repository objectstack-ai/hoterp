import { QuickJSScriptRunner } from '@objectstack/runtime';
import ts from 'typescript';
import { beforeAll, expect, it } from 'vitest';
import app from '../objectstack.config';

// The code of an action, a hook or a job that is written as a text. Type checking does not read a text, so nothing else notices a name that is declared nowhere
// before somebody presses the button that comes to it. Code that names a function as its `handler` is checked by TypeScript and is not looked at here (#338).
// PLATFORM-GAP objectstack-ai/objectstack#13718, mended there by `handler`: for texts nothing more is to come, and this file goes with the last of them.

type Code = { kind: 'action' | 'hook' | 'job'; name: string; source: string };

const codeOf = (kind: Code['kind'], all: readonly unknown[] = []): Code[] =>
  (all as { name: string; body?: { source?: string } }[]).flatMap(({ name, body }) => (body?.source ? [{ kind, name, source: body.source }] : []));

/** What the sandbox itself has, as `Math` and `JSON`. It is asked, because it has neither all that Node has nor all that the language has. */
let provided: string[];
beforeAll(async () => {
  const names = { language: 'js' as const, source: 'return Object.getOwnPropertyNames(globalThis);', capabilities: [] };
  const { value } = await new QuickJSScriptRunner().runScript(names, { input: {} }, { origin: { kind: 'hook', name: 'names_of_the_sandbox' } });
  // Those with two underscores are the platform's own.
  provided = (value as string[]).filter((name) => !name.startsWith('__'));
});

/** Whether the name stands for something, unlike the `b` of `a.b`, `{ b: 1 }`, `const { b: c } = a` and `break b`. */
const standsForSomething = (name: ts.Identifier) => {
  const { parent } = name;
  if (ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent) || ts.isMethodDeclaration(parent) || ts.isAccessor(parent)) return parent.name !== name;
  if (ts.isBindingElement(parent)) return parent.propertyName !== name;
  return !ts.isLabeledStatement(parent) && !ts.isBreakOrContinueStatement(parent);
};

/** Every name that is used where nothing declares it, as `action erp_post_bill: dayOf`. */
const undeclared = (all: Code[]) => {
  const files = new Map([['/sandbox.d.ts', provided.map((name) => `declare var ${name}: any;`).join('\n')]]);
  // The platform hands an action its parameters and the context, a hook and a job the context alone.
  for (const { kind, name, source } of all) files.set(`/${kind} ${name}.ts`, `(async (${kind === 'action' ? 'input, ctx' : 'ctx'}) => {${source}\n})`);

  // TypeScript without its library, or it would know names that the sandbox lacks.
  const options: ts.CompilerOptions = { noLib: true, noEmit: true, types: [], target: ts.ScriptTarget.ESNext, moduleDetection: ts.ModuleDetectionKind.Force };
  const host: ts.CompilerHost = {
    ...ts.createCompilerHost(options),
    fileExists: (file) => files.has(file),
    readFile: (file) => files.get(file),
    getSourceFile: (file, version) => (files.has(file) ? ts.createSourceFile(file, files.get(file)!, version) : undefined),
  };
  const program = ts.createProgram([...files.keys()], options, host);
  const checker = program.getTypeChecker();
  return all.flatMap(({ kind, name }) => {
    const names = new Set<string>();
    const look = (node: ts.Node) => {
      if (ts.isIdentifier(node) && standsForSomething(node)) {
        const declared = ts.isShorthandPropertyAssignment(node.parent) ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
        if (!declared) names.add(node.text);
      }
      ts.forEachChild(node, look);
    };
    look(program.getSourceFile(`/${kind} ${name}.ts`)!);
    return [...names].map((found) => `${kind} ${name}: ${found}`);
  });
};

it('the code of every action, hook and job names only what is declared', () => {
  const actions = [...(app.actions ?? []), ...app.objects!.flatMap((object) => object.actions ?? [])];
  const all = [...codeOf('action', [...new Set(actions)]), ...codeOf('hook', app.hooks), ...codeOf('job', app.jobs)];
  // When there is none left, this file has done its work: remove it.
  expect(all.length).toBeGreaterThan(0);
  expect(undeclared(all)).toEqual([]);
});

it('a name that nothing declares is found, however it is used', () => {
  const action = (name: string, source: string): Code => ({ kind: 'action', name, source });
  expect(undeclared([
    action('called', 'const day = (at) => at; return dayOf(input.date);'),
    action('nearly_right', 'const dayOf = (at) => at; return dayOff(ctx.record.date);'),
    action('put_in_a_row', 'return { rows: [{ total }] };'),
    action('in_another_block', 'if (input.all) { const lines = []; } return () => lines.length;'),
    action('only_in_node', 'console.log(Buffer, process, require); setTimeout(() => fetch(new URL(input.url)));'),
    { kind: 'hook', name: 'an_action_has_it', source: 'ctx.input.day = input.day;' },
    action('nothing_wrong', 'const { a, ...rest } = input; label: for (const [key, value] of Object.entries(rest)) if (Math.max(value, a)) continue label; return new Map(ctx.rows);'),
  ])).toEqual([
    'action called: dayOf',
    'action nearly_right: dayOff',
    'action put_in_a_row: total',
    'action in_another_block: lines',
    ...['console', 'Buffer', 'process', 'require', 'setTimeout', 'fetch', 'URL'].map((name) => `action only_in_node: ${name}`),
    'hook an_action_has_it: input',
  ]);
});
