// One file per language, put into one bundle; objectstack.config.ts lists the
// same languages in its `i18n` block. The first version ships in English only.
import { defineTranslationBundle } from '@objectstack/spec/system';
import { en } from './en.translation.js';

export const translationBundle = defineTranslationBundle({ en });
