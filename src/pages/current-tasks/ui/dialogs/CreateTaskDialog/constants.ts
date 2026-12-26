import { TASK_COUNT_FORMS } from "../../task-count.constants";

export const CREATED_TASK_FORMS = { ...TASK_COUNT_FORMS, one: "задачу" };

export const CREATE_FORM_COPY = {
  create: "Создать",
  retry: "Повторить добавление",
} as const;
