/**
 * Rule 252 of docs/stages/05/design.md, for whoever shows it: which warehouses are planned together. The calculation works out for itself where a row counts.
 *
 * `placesIn(warehouses, main)` answers `places`, a list of `{ place, warehouses }`, and `leftOut`, all by code. The main one stands first, whatever its code. `named(…)`
 * writes a list of warehouses as their codes. A place whose own warehouse is inactive is not planned, so all of it is left out. An inactive warehouse counts in
 * its place as long as something is in it, and is named only when it was given.
 */
export const PLACES = `
const named = (warehouses) => warehouses.map(({ code }) => code).join(', ');
const placesIn = (warehouses, main) => {
  const byCode = [...warehouses].sort((one, other) => (one.id === main ? -1 : other.id === main ? 1 : one.code < other.code ? -1 : 1));
  const placeOfWarehouse = ({ id, planned, planned_with }) =>
    id === main ? main : planned === 'by_itself' ? id : planned === 'with_another' ? planned_with : planned === 'not_at_all' ? null : main;
  const active = new Map(byCode.filter((warehouse) => warehouse.active !== false).map((warehouse) => [warehouse.id, warehouse]));
  const places = new Map();
  const leftOut = [];
  for (const warehouse of byCode) {
    const place = active.get(placeOfWarehouse(warehouse));
    if (!place) leftOut.push(warehouse);
    else places.set(place.id, { place, warehouses: [...(places.get(place.id)?.warehouses ?? []), warehouse] });
  }
  return { places: [...places.values()], leftOut };
};
`;
