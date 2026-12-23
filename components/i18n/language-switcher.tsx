"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_NAMES, type Locale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

export function saveLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
  document.documentElement.lang = locale;
}

/** One-tap switch between English and Nepali (shows the other language). */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  const next: Locale = locale === "ne" ? "en" : "ne";
  return (
    <button
      type="button"
      lang={next}
      disabled={pending}
      onClick={() => {
        saveLocale(next);
        start(() => router.refresh());
      }}
      title={t("common.switchLanguage")}
      className={cn(
        "flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-primary hover:bg-accent disabled:opacity-60",
        className,
      )}
    >
      <Languages className="size-4" aria-hidden />
      {LOCALE_NAMES[next]}
    </button>
  );
}
