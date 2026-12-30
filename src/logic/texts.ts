/**
 * For a button that tells somebody. `ctx.text` reads the company's language, so take the texts before the transaction, `await ctx.text('title', holes('job'))`, and fill them inside,
 * `filled(title, { job })`: then nothing that is locked waits for them, and a text that is used for many rows is read once.
 */
export const holes = (...names: string[]) => Object.fromEntries(names.map((name) => [name, '{{' + name + '}}']));
export const filled = (text: string, values: Record<string, unknown>) => text.replace(/{{(\w+)}}/g, (hole, name) => String(values[name] ?? hole));
