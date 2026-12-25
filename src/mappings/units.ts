/**
 * What people write for a unit in a spreadsheet, and the code HotERP keeps. The import itself reads one name and one symbol of a unit, such
 * as "piece" and "kg", and of somebody who may not see the units of the organization the code alone. These are the plurals, the short forms and the
 * other spellings too. The codes themselves need no entry.
 */
const NAMES: Record<string, string[]> = {
  H87: ['piece', 'pieces', 'pc', 'pcs', 'pc.', 'pcs.', 'each', 'ea', 'unit', 'units'],
  PR: ['pair', 'pairs'],
  DZN: ['dozen', 'dozens'],
  XBG: ['bag', 'bags'],
  XBE: ['bundle', 'bundles'],
  XBO: ['bottle', 'bottles'],
  XBX: ['box', 'boxes'],
  XCT: ['carton', 'cartons'],
  XCS: ['case', 'cases'],
  XCR: ['crate', 'crates'],
  XDR: ['drum', 'drums'],
  XPK: ['package', 'packages', 'pack', 'packs'],
  XPX: ['pallet', 'pallets'],
  XRO: ['roll', 'rolls'],
  XSA: ['sack', 'sacks'],
  KGM: ['kilogram', 'kilograms', 'kg'],
  GRM: ['gram', 'grams', 'g'],
  TNE: ['tonne', 'tonnes', 'metric ton', 'metric tons'],
  LBR: ['pound', 'pounds', 'lb', 'lbs'],
  ONZ: ['ounce', 'ounces', 'oz'],
  MTR: ['metre', 'metres', 'meter', 'meters', 'm'],
  CMT: ['centimetre', 'centimetres', 'centimeter', 'centimeters', 'cm'],
  MMT: ['millimetre', 'millimetres', 'millimeter', 'millimeters', 'mm'],
  KMT: ['kilometre', 'kilometres', 'kilometer', 'kilometers', 'km'],
  INH: ['inch', 'inches', 'in'],
  FOT: ['foot', 'feet', 'ft'],
  YRD: ['yard', 'yards', 'yd'],
  MTK: ['square metre', 'square metres', 'square meter', 'square meters', 'm²', 'm2', 'sqm'],
  FTK: ['square foot', 'square feet', 'ft²', 'ft2', 'sq ft', 'sqft'],
  MTQ: ['cubic metre', 'cubic metres', 'cubic meter', 'cubic meters', 'm³', 'm3'],
  LTR: ['litre', 'litres', 'liter', 'liters', 'l'],
  MLT: ['millilitre', 'millilitres', 'milliliter', 'milliliters', 'ml'],
  HUR: ['hour', 'hours', 'hr', 'hrs', 'h'],
  GLL: ['US gallon', 'US gallons', 'gallon', 'gallons', 'gal'],
};

const capitalized = (name: string) => name.replace(/(^| )[a-z]/g, (letter) => letter.toUpperCase());

/** Each name as it stands, with capital first letters, in small letters and in capitals. */
export const UNIT_CODES: Record<string, string> = Object.fromEntries(
  Object.entries(NAMES).flatMap(([code, names]) =>
    [code.toLowerCase(), ...names].flatMap((name) => [name, capitalized(name), name.toLowerCase(), name.toUpperCase()].map((spelling) => [spelling, code])),
  ),
);
