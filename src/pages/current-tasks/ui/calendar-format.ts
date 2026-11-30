import type { TaskPeriod } from "../model/types";
import {
  COMPACT_RANGE_FORMATS, DATE_RANGE_SEPARATOR, DAY, DAY_MONTH, FULL_RANGE_FORMATS, SAME_MONTH_RANGE_SEPARATOR,
} from "./calendar-format.constants";

export { FULL_DATE, MONTH_NAME } from "./calendar-format.constants";

export function dayMonthText(date: string): string {
  return DAY_MONTH.format(new Date(date));
}

export function periodText({ start, end }: TaskPeriod, { isCompact = false } = {}): string {
  if (start === end) return dayMonthText(start);

  const first = new Date(start);
  const last = new Date(end);

  const isSameYear = first.getUTCFullYear() === last.getUTCFullYear();
  const isSameMonth = isSameYear && first.getUTCMonth() === last.getUTCMonth();
  if (isSameMonth) return `${DAY.format(first)}${SAME_MONTH_RANGE_SEPARATOR}${DAY_MONTH.format(last)}`;

  const { sameYear, differentYear } = isCompact ? COMPACT_RANGE_FORMATS : FULL_RANGE_FORMATS;
  const display = isSameYear ? sameYear : differentYear;
  return `${display.format(first)}${DATE_RANGE_SEPARATOR}${display.format(last)}`;
}
