/**
 * What people write for a unit in a spreadsheet, and the code HotERP keeps. A unit field takes the code only, and the import says no reason
 * when it refuses a name (objectstack-ai/objectstack#44369), so the names are translated here. The codes themselves need no entry.
 *
 * PLATFORM-CANDIDATE: names of units in an import are asked of the platform in objectstack-ai/objectstack#44370. This file goes with it.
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

/** The code of each name and code in small letters, for a body that looks up what a person typed. */
export const UNIT_WORDS: Record<string, string> = Object.fromEntries(Object.entries(UNIT_CODES).filter(([word]) => word === word.toLowerCase()));

/** The first name of each unit, to say in a message what a code means. */
export const UNIT_NAMES: Record<string, string> = Object.fromEntries(Object.entries(NAMES).map(([code, [name]]) => [code, name]));
