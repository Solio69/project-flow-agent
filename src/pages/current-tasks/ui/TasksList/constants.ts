import { SPACE } from "../../../../shared/lib";
import { TASK_GROUP_KIND } from "../../model/current-tasks.constants";
import { TODAY_HEADING } from "../../model/parse-current-tasks.constants";
import type { LinkedTaskGroup } from "../../model/linked-tasks";

export const DIAGNOSTIC_LABEL_SUFFIX = `.${SPACE}`;
export const TASK_MOVE_CONTROL_SELECTOR = "button[data-task-path]";
export const MIN_PROJECTS_FOR_REORDER = 2;
export const PROJECT_GRIP_SELECTOR = "button.pfa-project-grip";
export const PROJECT_ORDER_PANEL_SELECTOR = "[data-project-order-line]";
export const PROJECT_DRAG_GAP = "pfa-project-drag-gap";
export const PROJECT_DRAG_PREVIEW = "pfa-project-drag-preview";
export const PROJECT_DRAG_ACTIVE = "pfa-project-drag-active";
export const PRIMARY_BUTTON = 0;
export const PROJECT_ORDER_COPY = {
  grip: (title: string) => `Изменить порядок проекта «${title}»`,
  drag: "Перетащить проект",
  up: "Выше",
  down: "Ниже",
} as const;
export const PROJECT_ORDER_ICONS = { grip: "grip-vertical", up: "arrow-up", down: "arrow-down" } as const;

export const COPY = {
  diagnosticsTitle: "Замечания к заметке",
  lineLabel: "Строка",
};

export const EMPTY_TODAY: LinkedTaskGroup = {
  kind: TASK_GROUP_KIND.today,
  line: 0,
  title: TODAY_HEADING,
  tasks: [],
};
