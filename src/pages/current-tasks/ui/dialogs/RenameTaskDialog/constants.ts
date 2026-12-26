import { taskCountText } from "../../task-count";

const PROJECT_VERBS = {
  one: "попадёт",
  other: "попадут",
};

export const EDIT_COPY = {
  retry: "Повторить сохранение",
  current: "Изменения коснутся только этой сессии.",
  disable: "Эта сессия станет обычной задачей. Остальные сессии сохранятся.",
  single: "Текущая задача станет первой сессией. Новых задач не появится.",
  inProject: "Текущая задача входит в это число. Новые сессии появятся сразу под ней.",
  inWork: (extra: number, project: string) =>
    `В работе останется одна сессия, ещё ${taskCountText(extra, PROJECT_VERBS)} в проект «${project}».`,
} as const;
