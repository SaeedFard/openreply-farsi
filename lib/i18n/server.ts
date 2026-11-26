import { cache } from "react";
import { cookies } from "next/headers";
import { createI18n, isLocale, LOCALE_COOKIE, resolveLocale } from "./index";

export const getI18n = cache(async () => {
  const cookieStore = await cookies();
  const saved = cookieStore.get(LOCALE_COOKIE)?.value;
  // Without a saved choice, DEFAULT_LOCALE (e.g. "fa") picks the starting
  // language for this deployment; unset or invalid values fall back to English.
  return createI18n(isLocale(saved) ? saved : resolveLocale(process.env.DEFAULT_LOCALE));
});
