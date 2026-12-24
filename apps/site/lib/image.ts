import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Width and height of a PNG in public/images, so that the page does not jump while it loads. */
export function sizeOf(name: string) {
  const file = readFileSync(join(process.cwd(), 'public/images', name));
  return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
}
