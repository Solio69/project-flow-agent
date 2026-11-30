const locale = "ru-RU";
const timeZone = "UTC";
export const DAY = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone });
export const DAY_MONTH = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone });
export const FULL_DATE = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone });
export const MONTH_NAME = new Intl.DateTimeFormat(locale, { month: "long", timeZone });
export const COMPACT_RANGE_FORMATS = {
  sameYear: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone }),
  differentYear: new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone }),
};
export const FULL_RANGE_FORMATS = { sameYear: DAY_MONTH, differentYear: FULL_DATE };
export const SAME_MONTH_RANGE_SEPARATOR = "–";
export const DATE_RANGE_SEPARATOR = " — ";
