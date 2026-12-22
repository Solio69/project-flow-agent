import { CURRENT_TASKS_FILENAME } from "../model/current-tasks.constants";

//TODO: Старое имя общей заметки поддерживается до переименования во фреймворке.
const LEGACY_SOURCE_FILENAME = "Текущие действия.md";
const VAULT_PROJECTS_FOLDER = "Проекты/";
export const SOURCE_PATHS = [CURRENT_TASKS_FILENAME, LEGACY_SOURCE_FILENAME]
  .flatMap((filename) => [filename, `${VAULT_PROJECTS_FOLDER}${filename}`]);
export const TASK_DATE_YEAR_ZERO_PREFIX = "0000-";
export const TRASH_STAGING_PREFIX = ".pfa-trash-";
export const TRASH_STAGING_NAME_LIMIT = 255;
export const WINDOWS_TRASH_PATH_LIMIT = 259;
export const VAULT_EVENTS = { create: "create", modify: "modify", remove: "delete", rename: "rename" } as const;
export const METADATA_CHANGED = "changed";
export const DIAGNOSTIC_COPY = {
  missingProjectNote: (title: string) => `Не найдена заметка проекта «${title}».`,
  missingTaskNote: (link: string) => `Не найдена заметка «${link}».`,
  invalidTaskId: "Не удалось прочитать ID задачи.",
  unknownTaskProject: "Не удалось определить проект задачи.",
  missingLinkedNote: "Связанная заметка не найдена.",
};
