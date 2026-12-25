/**
 * How many decimals the currencies have that do not have two, by ISO 4217. The same as `CURRENCY_FRACTION_DIGITS` of `@objectstack/spec/data`, which a function in
 * src/logic cannot import. test/shared-code.test.ts holds the two together.
 */
export const OTHER_DECIMALS: Record<string, number> = {
  AFN: 0, ALL: 0, BIF: 0, CLP: 0, COP: 0, DJF: 0, GNF: 0, HUF: 0, IDR: 0, IQD: 0, IRR: 0, ISK: 0, JPY: 0, KMF: 0, KPW: 0, KRW: 0, LAK: 0, LBP: 0, MGA: 0, MMK: 0, PKR: 0, PYG: 0, RWF: 0, SLL: 0, SOS: 0, SYP: 0, UGX: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0, YER: 0,
  BHD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
};
/** Without any currency, two decimals are taken. */
export const decimalsOf = (currency: string | null | undefined) => OTHER_DECIMALS[currency!] ?? 2;
