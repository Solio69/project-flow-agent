import { LOCALE, TASK_COUNT_FORMS } from "./task-count.constants";

const pluralRules = new Intl.PluralRules(LOCALE);

export function taskCountText(count: number, forms = TASK_COUNT_FORMS) {
  return `${count} ${forms[pluralRules.select(count)] ?? forms.other}`;
}
