"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { createI18n, localeDirection, type Locale } from "./index";

// Shared components on the English marketing pages work without a provider.
const I18nContext = createContext(createI18n("en"));

export function I18nProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: React.ReactNode;
}) {
  const value = useMemo(() => createI18n(locale), [locale]);
  const dir = localeDirection(locale);

  useEffect(() => {
    const root = document.documentElement;
    const previous = { lang: root.lang, dir: root.dir };
    root.lang = locale;
    root.dir = dir;
    return () => {
      root.lang = previous.lang;
      root.dir = previous.dir;
    };
  }, [locale, dir]);

  return (
    <I18nContext.Provider value={value}>
      {dir === "rtl" && (
        // Persian UI font, loaded only when a right-to-left language is active.
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400..700&display=swap"
          precedence="default"
        />
      )}
      <div lang={locale} dir={dir} className="contents">
        {children}
      </div>
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
