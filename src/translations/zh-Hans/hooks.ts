import type { TranslationData } from '@objectstack/spec/system';
import * as hooks from '../../hooks/index.js';
import { refusalsOf } from './refusals.js';

/** Every hook that refuses something, with the sentences of the codes it declares. */
export const hookRefusals: TranslationData['hooks'] = Object.fromEntries(
  Object.values(hooks)
    .filter((hook) => hook.refusals)
    .map((hook) => [hook.name, { refusals: refusalsOf(hook) }]),
);
