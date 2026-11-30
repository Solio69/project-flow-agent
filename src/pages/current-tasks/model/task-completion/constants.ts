export const CHECKED_MARK = "x";
export const CHECKBOX_START = "[";
export const TASK_COMPLETED_DATE = "completed_at";
export const TASK_COMPLETION_ORIGIN = "completion_origin";
export const INVALID_COMPLETION_ORIGIN_SEGMENT = /^\.{1,2}$|[\\:]/u;
export const TASK_COMPLETION_COPY = {
  projectMissing: "Не удалось определить проект задачи для архивации.",
  originMissing: "Не удалось определить исходную папку задачи в архиве.",
  folderMissing: (path: string) => `Не найдена папка «${path}».`,
  failed: "Не удалось переместить файл задачи при изменении отметки.",
  partial: (path: string) => `Не удалось обновить отметку. Проверьте ссылку на файл «${path}».`,
  rollbackFailed: (path: string) => `Не удалось завершить отметку и восстановить свойства выполнения в «${path}».`,
  cleanupFailed: (path: string) => `Отметка снята. Не удалось очистить свойства выполнения в «${path}».`,
} as const;
