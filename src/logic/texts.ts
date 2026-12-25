/**
 * For a button that tells somebody. `ctx.text` reads the company's language over a connection of its own, so an action that asks for a text inside its
 * transaction waits for a second one while it holds the first: on a database with one it never ends, and enough people at once use up any number of them
 * (PLATFORM-GAP objectstack-ai/objectstack#45011). ⛔ So take the texts before the transaction, `await ctx.text('title', holes('job'))`, and fill them inside,
 * `filled(title, { job })`.
 */
export const holes = (...names: string[]) => Object.fromEntries(names.map((name) => [name, '{{' + name + '}}']));
export const filled = (text: string, values: Record<string, unknown>) => text.replace(/{{(\w+)}}/g, (hole, name) => String(values[name] ?? hole));
