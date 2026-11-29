export const TASK_MOVE_COPY = {
  todaySection: "Для переноса нужен ровно один раздел «Сегодня» в заметке текущих задач.",
  projectSection: "Не удалось однозначно определить список проекта для этой задачи.",
  activeTaskRequired: "Для переноса сначала сними отметку выполнения.",
  workMissing: "В выбранном проекте не найдена папка work.",
  failed: "Не удалось перенести файл задачи.",
  partial: (path: string) => `Не удалось завершить перенос. Файл задачи находится по пути «${path}».`,
} as const;

export const PROJECT_WORK = "work";
