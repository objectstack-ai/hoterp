/** Decimals kept as whole hundred-thousandths: 5 decimals is the most any quantity, unit or cost may have. */
export const PLACES = 5;
/** Decimals of a product of two such numbers, such as 1.00001 packs of 2.5 pieces. Several drafts are added up like this, and only what remains is rounded. */
export const EXACT_PLACES = 2 * PLACES;
/** A number in hundred-thousandths with the decimals of a product. */
export const exactly = (value: bigint): bigint => value * 10n ** BigInt(EXACT_PLACES - PLACES);

/** The value in hundred-thousandths, or `null` when it has more than 5 decimals. The same for another number of `places`. */
export function parseDecimal(value: string | number, places = PLACES): bigint | null {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value));
  if (!match) throw new TypeError(`Not a decimal: ${value}`);
  const [, sign, whole, fraction = '', exponent = '0'] = match;
  // value = digits × 10^shift of the last place
  const digits = BigInt(whole + fraction);
  const shift = places - fraction.length + Number(exponent);
  const divisor = 10n ** BigInt(Math.max(0, -shift));
  if (digits % divisor !== 0n) return null;
  const size = (digits / divisor) * 10n ** BigInt(Math.max(0, shift));
  return sign === '-' ? -size : size;
}

/** Plain notation without trailing zeros: `-0.05`, `12`. */
export function formatDecimal(value: bigint, places = PLACES): string {
  const digits = (value < 0n ? -value : value).toString().padStart(places + 1, '0');
  const fraction = digits.slice(-places).replace(/0+$/, '');
  return `${value < 0n ? '-' : ''}${digits.slice(0, -places)}${fraction && `.${fraction}`}`;
}

/** The nearest multiple of `step`, a half away from zero. */
export function roundHalfAway(value: bigint, step: bigint): bigint {
  const size = value < 0n ? -value : value;
  const rounded = ((2n * size + step) / (2n * step)) * step;
  return value < 0n ? -rounded : rounded;
}
