import { TASK_COUNT_FORMS } from "../../task-count.constants";

export const INITIAL_SESSIONS = { isEnabled: false, count: 2 };
export const CREATED_TASK_FORMS = { ...TASK_COUNT_FORMS, one: "задачу" };

export const CREATE_FORM_COPY = {
  create: "Создать",
  retry: "Повторить добавление",
} as const;
