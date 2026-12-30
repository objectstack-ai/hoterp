import { expect, it } from 'vitest';
import { bootStack } from './kit/boot';
import { bootCompany, PERMISSION_SETS, type Role } from './fixtures/stock-company';
import config from './fixtures/config';

type Entry = { id: string; type: string; reportName?: string; visible?: { source: string } | string; requiredPermissions?: string[]; children?: Entry[] };
type Set = { name: string; objects?: Record<string, { allowRead?: boolean }>; systemPermissions?: string[] };

/** A page that totals by a field which somebody may not read answers "You don't have access". So its entry asks for the right to read that field too. */
it('A report of the menu answers everybody who is shown its entry', async () => {
  const all = config as unknown as { apps: { areas: { navigation: Entry[] }[] }[]; permissions: Set[]; reports: any[] };
  const stack = await bootStack(config as never);
  try {
    const { tokens } = await bootCompany(stack);
    const refused: string[] = [];
    let asked = 0;
    for (const role of Object.keys(tokens) as Role[]) {
      const sets = all.permissions.filter((set) => set.name === 'erp_employee' || set.name === PERMISSION_SETS[role]);
      const reads = (object: string) => sets.some((set) => set.objects?.[object]?.allowRead === true);
      const holds = (permission: string) => sets.some((set) => set.systemPermissions?.includes(permission));
      /** `visible` is told to the browser, which hides the entry. Here it is worked out from the sets, for the one form these rules have. */
      const shown = (entry: Entry) => {
        const rule = (typeof entry.visible === 'string' ? entry.visible : entry.visible?.source) ?? 'true';
        const plain = rule
          .replace(/current_user\.can\('(\w+)', 'read'\)/g, (_, object) => String(reads(object)))
          .replace(/current_user\.hasCapability\('(\w+)'\)/g, (_, permission) => String(holds(permission)))
          .replace(/'(\w+)' in current_user\.positions/g, (_, position) => String(sets.some((set) => set.name === position)));
        if (!/^[\s!&|()truefals]*$/.test(plain)) throw new Error(`${entry.id}: a rule of another form, ${rule}`);
        return (entry.requiredPermissions ?? []).every(holds) && Boolean(new Function(`return ${plain}`)());
      };
      const walk = async (entries: Entry[]) => {
        for (const entry of entries.filter(shown)) {
          const report = all.reports.find((one) => one.name === entry.reportName);
          if (report) {
            asked += 1;
            const answer = await stack.apiAs(tokens[role], 'POST', '/analytics/dataset/query', {
              datasetName: report.dataset, selection: { dimensions: [...(report.rows ?? []), ...(report.columns ?? [])], measures: report.values ?? [], runtimeFilter: report.runtimeFilter },
            });
            if (answer.status !== 200) refused.push(`${role}: ${entry.id} ${answer.status}`);
          }
          await walk(entry.children ?? []);
        }
      };
      for (const area of all.apps[0].areas) await walk(area.navigation);
    }
    expect(asked).toBeGreaterThan(40);
    expect(refused).toEqual([]);
  } finally {
    await stack.stop?.();
  }
}, 600_000);
