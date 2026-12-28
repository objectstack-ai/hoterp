import { describe, expect, it } from 'vitest';
import config from '../objectstack.config';
import { main } from '../src/apps';

// The colour of an object is the colour of its icon in the menu, on its lists and records and in the search. The rules:
// - Two objects that stand one below the other in the menu have different colours.
// - Lines, taxes and other parts have the colour of the document they belong to, unless they have an entry of their own in the menu. The units of an item are the one exception.
// - Red is not used, so that it stays free for alarms. Gray, which is also what an object without a colour gets, is for settings only.
describe('the colours of the objects', () => {
  const colours = new Map(config.objects!.map(({ name, color }) => [name, color as string | undefined]));

  it('every object has one, never red, and gray only for the settings', () => {
    expect(colours.size).toBeGreaterThan(90);
    const wrong = [...colours].filter(([name, colour]) => !colour || colour === 'red' || (colour === 'gray') !== (name === 'erp_settings'));
    expect(wrong).toEqual([]);
  });

  it('two objects one below the other in the menu have different ones', () => {
    type Entry = { id?: string; type: string; objectName?: string; children?: Entry[] };
    let compared = 0;
    const same: string[] = [];
    // An entry of another kind, as a dashboard, a report or a group, parts the two beside it. Two lists of one object share its colour. The platform's own objects have the platform's.
    const walk = (entries: Entry[]): void =>
      entries.forEach((entry, i) => {
        walk(entry.children ?? []);
        const [above, here] = [entries[i - 1]?.objectName, entry.objectName];
        if (!above || !here || above === here || !colours.has(above) || !colours.has(here)) return;
        compared += 1;
        if (colours.get(above) === colours.get(here)) same.push(`${entries[i - 1].id} and ${entry.id}: ${colours.get(here)}`);
      });
    // The menu of an app with modules is in its areas (#526).
    const { navigation, areas } = main as unknown as { navigation?: Entry[]; areas?: { navigation?: Entry[] }[] };
    for (const menu of [navigation, ...(areas ?? []).map((area) => area.navigation)]) walk(menu ?? []);
    expect(compared).toBeGreaterThan(20);
    expect(same).toEqual([]);
  });
});
