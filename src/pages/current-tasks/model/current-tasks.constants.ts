export const CURRENT_TASKS_FILENAME = "Текущие задачи.md";
export const TASK_ID_PREFIX = "tsk_";
export const TASK_ID_PATTERN = new RegExp(`^${TASK_ID_PREFIX}\\S+$`, "u");
export const TASK_ID_FIELD = "id";
//TODO: Сохранённые рабочие пространства Obsidian используют этот идентификатор.
export const CURRENT_TASKS_VIEW = "project-flow-agent-current-actions";
export const CURRENT_TASKS_TITLE = "Текущие задачи";
export const LIST_KEY_SEPARATOR = ":";

export const TASKS_FORMAT = { legacy: "legacy", properties: "properties" } as const;
export const TASK_GROUP_KIND = { project: "project", today: "today" } as const;
