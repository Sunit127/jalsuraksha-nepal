import type { Locale } from "./config";
import { en, type Messages } from "./messages/en";
import { ne } from "./messages/ne";

export const MESSAGES: Record<Locale, Messages> = { en, ne };

/** "a.b.c" paths to every string in the message tree. */
type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

export type MessageKey = Paths<Messages>;
export type Vars = Record<string, string | number>;
export type TFunction = (key: MessageKey, vars?: Vars) => string;

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** 12 → "१२" for Nepali text; other locales unchanged. */
export function localizeDigits(text: string, locale: Locale): string {
  return locale === "ne" ? text.replace(/[0-9]/g, (d) => DEVANAGARI_DIGITS[Number(d)]) : text;
}

function lookup(messages: Messages, key: string): string | undefined {
  let node: unknown = messages;
  for (const part of key.split(".")) {
    if (node && typeof node === "object" && part in node) node = (node as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof node === "string" ? node : undefined;
}

/**
 * Translator for one locale. `{name}` placeholders are filled from vars;
 * numeric values are written with Devanagari digits in Nepali. A key missing from a
 * translation falls back to English (never shows a raw key).
 */
export function createT(locale: Locale): TFunction {
  const messages = MESSAGES[locale];
  return (key, vars) => {
    const template = lookup(messages, key) ?? lookup(en, key) ?? key;
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (match: string, name: string) => {
      const value = vars[name];
      if (value === undefined) return match;
      // Numbers (and numeric strings such as "3.2") get Devanagari digits.
      return typeof value === "number" || /^-?[\d.,]+$/.test(value) ? localizeDigits(String(value), locale) : value;
    });
  };
}
