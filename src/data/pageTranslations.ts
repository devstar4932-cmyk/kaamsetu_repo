import type { PageStrings } from './pageTranslationTypes';
import { formatStr, isRtlLanguage } from './pageTranslationTypes';
import { PAGE_TRANSLATIONS_1 } from './pageTranslations1';
import { PAGE_TRANSLATIONS_2 } from './pageTranslations2';
import { PAGE_TRANSLATIONS_3 } from './pageTranslations3';
import { PAGE_TRANSLATIONS_4 } from './pageTranslations4';
import { PAGE_TRANSLATIONS_5 } from './pageTranslations5';

export type { PageStrings };
export { formatStr, isRtlLanguage };

export const PAGE_TRANSLATIONS: Record<string, PageStrings> = {
  ...PAGE_TRANSLATIONS_1,
  ...PAGE_TRANSLATIONS_2,
  ...PAGE_TRANSLATIONS_3,
  ...PAGE_TRANSLATIONS_4,
  ...PAGE_TRANSLATIONS_5,
};

export function getPageStrings(langCode: string): PageStrings {
  return PAGE_TRANSLATIONS[langCode] ?? PAGE_TRANSLATIONS.en;
}
