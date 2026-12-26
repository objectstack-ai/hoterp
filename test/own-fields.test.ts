import { expect, it } from 'vitest';
import * as objects from '../src/objects/index';
import * as pages from '../src/pages/index';

/**
 * hoterp#326: a page with the section `{ group: '*' }` draws every field that is in none of its groups. It is there for what a customer adds. A field of ours
 * that nobody has put into a group would come to light on it, for everybody who may read it.
 */
it('leaves no field of ours to the section for the fields of the customer', () => {
  const open = Object.values(pages).filter((page) => JSON.stringify(page).includes('"group":"*"'));
  expect(open.length).toBeGreaterThan(0);
  const left = open.flatMap((page) => {
    const { name, nameField, fields, fieldGroups = [] } = Object.values(objects).find((object) => object.name === page.object)!;
    const shown = JSON.stringify(page);
    const grouped = new Set(fieldGroups.filter(({ key, relatedList }) => relatedList || shown.includes(`"group":"${key}"`)).flatMap(({ fields = [] }) => fields));
    // The name is the title of the page.
    return Object.entries(fields).filter(([field, { hidden }]) => !hidden && field !== nameField && !grouped.has(field)).map(([field]) => `${name}.${field}`);
  });
  expect(left).toEqual([]);
});
