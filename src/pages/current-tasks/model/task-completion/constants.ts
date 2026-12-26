import { VAULT_PATH_SEPARATOR } from "../../../../shared/lib/note-path";
import { PROJECT_ARCHIVE } from "../task-archive/constants";

export const CHECKED_MARK = "x";
export const CHECKBOX_START = "[";
export const TASK_COMPLETED_DATE = "completed_at";
export const TASK_COMPLETION_ORIGIN = "completion_origin";
export const TASK_COMPLETION_NAME = "completion_name";
export const TASK_COMPLETION_TITLE = "completion_title";
export const TASK_COMPLETION_ALIAS_ORIGIN = "completion_alias_origin";
export const COMPLETED_FOLDER = "completed";
export const COMPLETION_SEPARATOR = " — ";
export const MIN_COMPLETION_PREFIX = 8;
export const COMPLETION_SUFFIX = / — ([a-z0-9_-]+)$/iu;
export const SAFE_TASK_ID = /^tsk_[a-z0-9_-]+$/iu;
export const TASK_ID_COMMENT_START = "<!-- pfa-task-id: ";
export const TASK_ID_COMMENT_END = " -->";
export const TASK_ID_COMMENT_PATTERN = /<!--[ \t]*pfa-task-id:[ \t]*(tsk_[a-z0-9_-]+)[ \t]*-->/iu;
export const ROW_TASK_ID_PATTERN = new RegExp(`[ \\t]?${TASK_ID_COMMENT_PATTERN.source}`, TASK_ID_COMMENT_PATTERN.flags);
export const TASK_ID_COMMENT_KEY = /<!--[ \t]*pfa-task-id\b/giu;
export const COMPLETED_FOLDER_SUFFIX = `${VAULT_PATH_SEPARATOR}${PROJECT_ARCHIVE}${VAULT_PATH_SEPARATOR}${COMPLETED_FOLDER}`;
export const INVALID_COMPLETION_ORIGIN_SEGMENT = /^\.{1,2}$|[\\:]/u;
export const INVALID_COMPLETION_FILENAME = /[\\/:<>*?"\r\n\u0000]/u;
export const TASK_COMPLETION_COPY = {
  projectMissing: "Не удалось определить проект задачи для архивации.",
  originMissing: "Не удалось определить исходную папку задачи в архиве.",
  folderMissing: (path: string) => `Не найдена папка «${path}».`,
  failed: "Не удалось переместить файл задачи при изменении отметки.",
  partial: (path: string) => `Не удалось обновить отметку. Проверьте ссылку на файл «${path}».`,
  rollbackFailed: (path: string) => `Не удалось завершить отметку и восстановить свойства выполнения в «${path}».`,
  cleanupFailed: (path: string) => `Отметка снята. Не удалось очистить свойства выполнения в «${path}».`,
} as const;
