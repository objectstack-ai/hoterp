// One file per language, put into one bundle; objectstack.config.ts lists the
// same languages in its `i18n` block.
import { defineTranslationBundle } from '@objectstack/spec/system';
import { en } from './en.translation.js';
import { zhHans } from './zh-Hans.translation.js';

export const translationBundle = defineTranslationBundle({ en, 'zh-Hans': zhHans });
