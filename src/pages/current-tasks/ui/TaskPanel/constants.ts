import { SPACE } from "../../../../shared/lib";
import { TODAY_HEADING } from "../../model/parse-current-tasks.constants";

export const COPY = {
  emptyToday: `${TODAY_HEADING} пока нет задач`,
  emptyProject: "На этот период задач нет",
  allTasksCompleted: "Все задачи выполнены",
  collapse: "Свернуть список проекта",
  expand: "Развернуть список проекта",
  archive: "Архивировать проект",
  copyPath: "Скопировать путь к файлу проекта",
};

export const ICONS = { chevron: "chevron-right", archive: "trash-2" } as const;
export const MIN_TASKS_FOR_GRIP = 2;
export const ENABLED_TASK_CONTROL = "input:enabled";
export const QUOTED_TITLE_PREFIX = `${SPACE}«`;
export const QUOTED_TITLE_SUFFIX = "»";

export const TASK_REORDER = {
  row: ".pfa-task[data-completed='false']",
  handle: "button.pfa-task-grip",
  otherControl: "button, input, label",
  listDragging: "is-reordering",
  gap: "pfa-drag-gap",
  ghost: "pfa-drag-ghost",
  mouse: "mouse",
  touch: "touch",
  primaryButton: 0,
} as const;
