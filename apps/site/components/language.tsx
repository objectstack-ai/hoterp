'use client';

import { Languages } from 'lucide-react';
import { LanguageSelect, type LanguageSelectProps } from 'fumadocs-ui/layouts/shared/slots/language-select';
import { SearchTrigger, type SearchTriggerProps } from 'fumadocs-ui/layouts/shared/slots/search-trigger';

// On a narrow screen Fumadocs puts the button for the language into the closed menu of the home page. Here it stands in the bar, beside the search.

/** What stands in the bar of a narrow screen: the search and the button for the language. */
export function SearchAndLanguage(props: SearchTriggerProps) {
  return (
    <>
      <SearchTrigger {...props} />
      <LanguageSelect>
        <Languages className="size-5" />
      </LanguageSelect>
    </>
  );
}

/** The button for the language in the bar of a wide screen. The menu of a narrow one asks for it too and does not show it. */
export function LanguageOnWide(props: LanguageSelectProps) {
  return <LanguageSelect {...props} className="max-lg:hidden" />;
}
