export const COPY = {
  history: "История",
  back: "Назад к текущим задачам",
  empty: "В истории пока нет задач",
  emptyPeriod: "За этот период выполненных задач в истории нет",
  unavailable: "Не удалось прочитать историю задач",
  unknownPeriod: "Без исходного периода",
} as const;
export const ICONS = { history: "history", back: "arrow-left", disclosure: "chevron-right" } as const;
export const FIRST_DAY_OF_MONTH = "01";
export const YEAR_LENGTH = 4;
export const TOP_SCROLL = 0;
export const HISTORY_PAGE_SELECTOR = ".pfa-task-history";
export const HISTORY_MONTH_SELECTOR = "details[data-history-month]";
export const HISTORY_ROW_SELECTOR = "[data-history-line]";
export const HISTORY_NOTE_LINK_SELECTOR = `${HISTORY_ROW_SELECTOR} a[href]`;
