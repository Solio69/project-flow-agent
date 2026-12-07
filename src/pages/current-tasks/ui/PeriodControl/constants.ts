import { KEYBOARD_KEY } from "../../../../shared/lib/dom";
import { DAYS_PER_WEEK } from "../../model/task-period";

export const COPY = {
  period: "Период",
  noPeriod: "Период не задан",
  choose: "Выбрать даты",
  picker: "Выбрать даты периода",
  clear: "Удалить даты периода",
  previous: "Предыдущий месяц",
  next: "Следующий месяц",
  reset: "Вернуться к сегодняшней дате и сбросить выбор",
  days: "Дни календаря",
  chooseStart: "Выбери дату начала",
  chooseEnd: "Выбери дату окончания",
  apply: "Применить",
} as const;

export const ICONS = { calendar: "calendar-days", previous: "chevron-left", next: "chevron-right" } as const;
export const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const { arrowLeft, arrowRight, arrowUp, arrowDown } = KEYBOARD_KEY;
export const DAY_OFFSETS: Readonly<Record<string, number | undefined>> = {
  [arrowLeft]: -1, [arrowRight]: 1, [arrowUp]: -DAYS_PER_WEEK, [arrowDown]: DAYS_PER_WEEK,
};

export const TAB_ORDER = 0;
export const REVEAL_TODAY = { block: "nearest", inline: "nearest", behavior: "instant" } as const;
