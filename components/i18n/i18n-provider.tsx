"use client";

import { createContext, useContext, useMemo } from "react";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config";
import { createT, localizeDigits, type TFunction } from "@/lib/i18n/translate";
import { translateValidation } from "@/lib/i18n/validation";
import { timeAgo as timeAgoBase } from "@/lib/utilities/format";
import { formatDistance } from "@/lib/utilities/geo";

type I18n = {
  locale: Locale;
  t: TFunction;
  /** "5 min ago" / "५ मिनेट अघि" */
  timeAgo: (value: string | Date | null | undefined) => string;
  /** Devanagari digits in Nepali. */
  num: (value: string | number) => string;
  /** "1.2 km" / "१.२ कि.मि." */
  distance: (meters: number) => string;
  /** A form validation message in the reader's language. */
  tv: (message: string | undefined) => string | undefined;
};

function build(locale: Locale): I18n {
  return {
    locale,
    t: createT(locale),
    timeAgo: (value) => timeAgoBase(value, new Date(), locale),
    num: (value) => localizeDigits(String(value), locale),
    distance: (meters) => {
      const text = formatDistance(meters);
      return locale === "ne" ? localizeDigits(text.replace(/ km$/, " कि.मि.").replace(/ m$/, " मि."), locale) : text;
    },
    tv: (message) => translateValidation(message, locale),
  };
}

const I18nContext = createContext<I18n>(build(DEFAULT_LOCALE));

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const value = useMemo(() => build(locale), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}
