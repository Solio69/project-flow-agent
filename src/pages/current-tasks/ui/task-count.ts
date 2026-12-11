import { LOCALE, TASK_COUNT_FORMS } from "./task-count.constants";

const pluralRules = new Intl.PluralRules(LOCALE);

export function taskCountText(count: number) {
  return `${count} ${TASK_COUNT_FORMS[pluralRules.select(count)] ?? TASK_COUNT_FORMS.other}`;
}
