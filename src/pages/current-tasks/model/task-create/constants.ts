import { UNCHECKED_MARK } from "../parse-current-tasks.constants";
import { TASK_ID_PREFIX } from "../current-tasks.constants";
import { COMPLETION_SEPARATOR, MIN_COMPLETION_PREFIX } from "../task-completion/constants";

export const TASK_TITLE_LIMIT = 200;
export const TASK_CREATE_COPY = {
  emptyTitle: "Введите название задачи.",
  invalidTitle: "Введите название без недопустимых символов и расширения .md.",
  titleTooLong: `Сократите название до ${TASK_TITLE_LIMIT} символов без .md`,
  occupiedPath: "В этой папке уже есть файл или папка с таким названием.",
  projectMissing: "Не удалось однозначно определить карточку проекта.",
  inboxMissing: "В выбранном проекте не найдена папка project inbox.",
  retryChanged: "Файл, созданный ранее, или его ID изменился. Проверьте файл перед повтором.",
  failed: "Не удалось создать задачу.",
  busy: "Дождитесь окончания предыдущей записи и повторите действие.",
  partial: (path: string, cause: string) => `Файл «${path}» создан. Добавление в список можно повторить. ${cause}`,
  invalidSessionCount: "Укажите целое положительное число сессий.",
  sessionScratchFailed: (path: string) => `Не удалось убрать временный файл «${path}».`,
  partialSessions: (created: number, linked: number, count: number, cause: string) =>
    `Создано файлов: ${created} из ${count}. Добавлено строк: ${linked} из ${count}. ${cause}`,
} as const;

export const PROJECT_INBOX = "project inbox";
export const TASK_RECURRING_FIELD = "recurring";
export const SESSION_SCRATCH_PREFIX = ".pfa-session-";
const SESSION_ID_LENGTH = 32;
export const GENERATED_SESSION_ID = new RegExp(`^${TASK_ID_PREFIX}[0-9a-f]{${SESSION_ID_LENGTH}}$`, "u");
export const GENERATED_COMPLETION_SUFFIX = new RegExp(
  `${COMPLETION_SEPARATOR}[0-9a-f]{${MIN_COMPLETION_PREFIX},${SESSION_ID_LENGTH}}$`, "iu",
);
export const FIRST_SESSION_NUMBER = 1;
export const MIN_SESSION_COUNT = 1;
export const SESSION_NUMBER_SUFFIX = / \(([1-9]\d*)\)\.md$/iu;
export const SESSION_TITLE_SUFFIX = /(?: \([1-9]\d*\))+$/u;
export const TASK_CREATE_TITLE = "Новая задача";
export const FILENAME_DOT = ".";
export const INVALID_TITLE_CHARACTERS = /[<>:"/\\|?*#[\]^\x00-\x1f]|%%/u;
export const RESERVED_FILENAME = /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/iu;
export const UUID_SEPARATOR = "-";
export const NEW_TASK_ROW_PREFIX = `- [${UNCHECKED_MARK}] `;
export const YAML_PROPERTY_SEPARATOR = ": ";
export const DEFAULT_LINE_ENDING = "\n";
