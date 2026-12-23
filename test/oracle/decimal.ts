/** Decimals kept as whole hundred-thousandths: 5 decimals is the most any quantity, unit or cost may have. */
export const PLACES = 5;

/** The value in hundred-thousandths, or `null` when it has more than 5 decimals. */
export function parseDecimal(value: string | number): bigint | null {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value));
  if (!match) throw new TypeError(`Not a decimal: ${value}`);
  const [, sign, whole, fraction = '', exponent = '0'] = match;
  // value = digits × 10^shift hundred-thousandths
  const digits = BigInt(whole + fraction);
  const shift = PLACES - fraction.length + Number(exponent);
  const divisor = 10n ** BigInt(Math.max(0, -shift));
  if (digits % divisor !== 0n) return null;
  const size = (digits / divisor) * 10n ** BigInt(Math.max(0, shift));
  return sign === '-' ? -size : size;
}

/** Plain notation without trailing zeros: `-0.05`, `12`. */
export function formatDecimal(value: bigint): string {
  const digits = (value < 0n ? -value : value).toString().padStart(PLACES + 1, '0');
  const fraction = digits.slice(-PLACES).replace(/0+$/, '');
  return `${value < 0n ? '-' : ''}${digits.slice(0, -PLACES)}${fraction && `.${fraction}`}`;
}

/** The nearest multiple of `step`, a half away from zero. */
export function roundHalfAway(value: bigint, step: bigint): bigint {
  const size = value < 0n ? -value : value;
  const rounded = ((2n * size + step) / (2n * step)) * step;
  return value < 0n ? -rounded : rounded;
}
