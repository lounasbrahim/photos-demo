import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./resources/en";

const DEFAULT_LANGUAGE = "en";

export function getI18n(initialLanguage = DEFAULT_LANGUAGE) {
  const i18n = createInstance();

  i18n.use(initReactI18next).init({
    fallbackLng: DEFAULT_LANGUAGE,
    interpolation: {
      escapeValue: false,
      format(value, format, lng = DEFAULT_LANGUAGE) {
        if (value instanceof Date) {
          switch (format) {
            case "short_month_and_day":
              return new Intl.DateTimeFormat(lng, {
                day: "numeric",
                month: "short",
              }).format(value);
            case "D MMMM YYYY":
              return new Intl.DateTimeFormat(lng, {
                day: "numeric",
                month: "long",
                year: "numeric",
              }).format(value);
          }
        }
        return String(value);
      },
    },
    simplifyPluralSuffix: true,
    lng: initialLanguage,
    defaultNS: "common",
    resources: {
      en,
    },
  });

  return i18n;
}
