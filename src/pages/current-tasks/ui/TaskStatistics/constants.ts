export const STATISTICS_COPY = {
  heading: "Статистика",
  back: "К текущим задачам",
  allTasks: "Все текущие задачи",
  progress: "Прогресс по задачам",
  projects: "Прогресс по проектам",
  taken: "Выполнено из взятых",
  remainder: "Осталось",
  empty: "В текущем списке нет задач для расчёта.",
  invalidPeriod: "Проверьте даты периода в «Текущих задачах».",
  unavailable: "Заметка текущих задач недоступна.",
  count: (amount: number, total: number) => `${amount} из ${total}`,
  denominator: (total: number) => `Доля от всех ${total} задач`,
  result: (amount: number, total: number) => `${amount} из ${total} задач выполнено`,
} as const;

export const STATISTICS_ICONS = { back: "arrow-left" } as const;
export const PERCENT = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });
export const PIE_RADIUS = 126;
export const PIE_VIEW_BOX = "-128 -128 256 256";
export const FULL_TURN = 2 * Math.PI;
export const PERCENT_SCALE = 100;
