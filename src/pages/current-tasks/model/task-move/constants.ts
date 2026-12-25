import { TODAY_HEADING } from "../parse-current-tasks.constants";

const disbandTitle = `Расформировать «${TODAY_HEADING}»`;

export const TASK_MOVE_COPY = {
  todaySection: `Для переноса нужен ровно один раздел «${TODAY_HEADING}» в заметке текущих задач.`,
  projectSection: "Не удалось однозначно определить список проекта для этой задачи.",
  activeTaskRequired: "Для переноса сначала сними отметку выполнения.",
  workMissing: "В выбранном проекте не найдена папка work.",
  failed: "Не удалось перенести файл задачи.",
  partial: (path: string) => `Не удалось завершить перенос. Файл задачи находится по пути «${path}».`,
} as const;

export const PROJECT_WORK = "work";
export const RETURN_TO_PROJECT_ICON = "arrow-down";

export const DISBAND_TODAY_COPY = {
  action: disbandTitle,
  title: `${disbandTitle}?`,
  detail: `Задачи из блока «${TODAY_HEADING}» вернутся в начало очередей своих проектов.`,
  submit: "Расформировать",
  saving: "Расформирование…",
  success: "Задачи возвращены в начало очередей.",
  failed: `Не удалось расформировать «${TODAY_HEADING}».`,
  partial: (path: string) => `Не удалось восстановить перенос. Проверьте файл по пути «${path}».`,
} as const;
