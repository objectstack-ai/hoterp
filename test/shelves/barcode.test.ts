import { describe, expect, it } from 'vitest';
import { barcodeOf } from '../../src/logic/shelves/barcode';

/** Reads the bars of the picture again: the widths of bars and spaces, by turns. */
const widthsOf = (picture: string) => {
  const svg = decodeURIComponent(picture.replace('data:image/svg+xml,', ''));
  const bars = [...svg.matchAll(/M(\d+) 0h(\d+)v40h-\2z/g)].map(([, at, width]) => [Number(at), Number(width)]);
  return { from: bars[0][0], until: bars.at(-1)![0] + bars.at(-1)![1], wide: Number(/viewBox="0 0 (\d+) 40"/.exec(svg)![1]), widths: bars.flatMap(([at, width], i) => (i + 1 < bars.length ? [width, bars[i + 1][0] - at - width] : [width])).join('') };
};

// The table of Code 128 in ISO/IEC 15417: start B is 211214, A (33) 111323, 1 (17) 123221, the value 68 141221, and the stop 2331112.
describe('The barcode of a shelf label', () => {
  it('writes A1 in Code 128 with its check symbol', () => {
    // 104 + 1 × 33 + 2 × 17 = 171, and 171 leaves 68 when it is divided by 103.
    const { widths, from, until, wide } = widthsOf(barcodeOf('A1'));
    expect(widths).toBe(['211214', '111323', '123221', '141221', '2331112'].join(''));
    // The light edge that a scanner needs is ten times the narrowest bar.
    expect([from, wide - until]).toEqual([10, 10]);
  });
  it('has 11 modules for each character, and 35 around them', () => {
    const { from, until } = widthsOf(barcodeOf('R12-03/B'));
    expect(until - from).toBe(8 * 11 + 35);
  });
  it('draws nothing for a character that the code does not have', () => {
    expect(barcodeOf('Größe')).toBe('');
    expect(barcodeOf('货架')).toBe('');
  });
});
