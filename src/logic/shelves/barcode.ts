/** Code 128 (set B) as a picture that a page can show: the platform has no block for a barcode. Bars and spaces of each symbol, by its value. */
const SYMBOLS = '212222222122222221121223121322131222122213122312132212221213221312231212112232122132122231113222123122123221223211221132221231213212223112312131311222321122321221312212322112322211212123212321232121111323131123131321112313132113132311211313231113231311112133112331132131113123113321133121313121211331231131213113213311213131311123311321331121312113312311332111314111221411431111111224111422121124121421141122141221112214112412122114122411142112142211241211221114413111241112134111111242121142121241114212124112124211411212421112421211212141214121412121111143111341131141114113114311411113411311113141114131311141411131211412211214211232';
const widths = (value: number) => SYMBOLS.slice(value * 6, value * 6 + 6);
export const barcodeOf = (text: string): string => {
  const values = [104, ...[...text].map((character) => character.charCodeAt(0) - 32)];
  if (values.slice(1).some((value) => value < 0 || value > 94)) return '';
  const check = values.reduce((sum, value, i) => sum + value * Math.max(i, 1), 0) % 103;
  let [at, bars] = [10, ''];
  for (const [i, width] of [...[...values, check].map(widths).join(''), ...'2331112'].entries()) {
    if (i % 2 === 0) bars += 'M' + at + ' 0h' + width + 'v40h-' + width + 'z';
    at += Number(width);
  }
  return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (at + 10) + ' 40"><path fill="#fff" d="M0 0h' + (at + 10) + 'v40H0z"/><path d="' + bars + '"/></svg>');
};
