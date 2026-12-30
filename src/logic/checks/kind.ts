import { KINDS, type Kind, type KindName } from '../../objects/kept-numbers.js';

/** What is known of a kept number, by the name of its kind. */
export const KIND = Object.fromEntries(KINDS.map((kind) => [kind.value, kind])) as unknown as Record<KindName, Kind>;
