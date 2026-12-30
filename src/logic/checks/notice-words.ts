import type { HookContext } from '@objectstack/spec/data';

interface Line {
  kind: string;
  record_name: string;
  kept?: string | null;
  worked_out?: string | null;
}
/** The words of a notice: rule 405 of docs/stages/07/design.md. */
export const checkNotice = async (ctx: HookContext<'erp_check_notice', 'beforeInsert'>) => {
  const { what, count, lines } = ctx.input;
  if (what !== 'differences') {
    ctx.input.title = await ctx.text(what === 'late' ? 'late' : 'failed');
    ctx.input.message = await ctx.text(what === 'late' ? 'late_message' : 'failed_message');
    return;
  }
  const said: string[] = [];
  for (const line of (lines as unknown as Line[] | null) ?? []) {
    const [number, where] = [await ctx.text(line.kind as 'on_hand'), line.record_name];
    const words = async (value?: string | null) => value || (await ctx.text('empty'));
    said.push(line.kept === undefined ? await ctx.text('line_without_numbers', { number, where }) : await ctx.text('line', { number, where, kept: await words(line.kept), worked_out: await words(line.worked_out) }));
  }
  ctx.input.title = await ctx.text('differences', { count: String(count) });
  ctx.input.message = await ctx.text('differences_message', { lines: said.join(' ') });
};
