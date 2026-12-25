import { VAULT_PATH_SEPARATOR } from "../../../../shared/lib/note-path";
import { COMPLETED_FOLDER } from "../task-completion";
import { TASK_ID_COMMENT_PATTERN } from "../task-completion/constants";

export const LEGACY_COMPLETED_FOLDER = `_archive${VAULT_PATH_SEPARATOR}${COMPLETED_FOLDER}`;
export const CURRENT_TASK_ID_MARKERS = new RegExp(TASK_ID_COMMENT_PATTERN.source, `${TASK_ID_COMMENT_PATTERN.flags}g`);
export const TASK_HISTORY_FILE = "История задач.md";
export const HISTORY_TRANSFER_STATUS = { pending: "pending", conflict: "conflict" } as const;
export const HISTORY_COPY = {
  action: "Перенести в историю",
  finishTransfer: "Завершить перенос",
  bulkAction: "Перенести выполненные в историю",
  success: (count: number) => `Перенесено в историю: ${count}.`,
  missingOwner: "Не удалось подтвердить проект задачи.",
  missingTask: "Не удалось подтвердить выполненную строку и её файл.",
  historyChanged: "История изменилась или недоступна. Повторите перенос.",
  transferPending: "Сначала завершите перенос этой задачи в историю.",
  transferConflict: "Запись этой задачи в истории неоднозначна. Проверьте ссылку, проект и дату.",
  ambiguousDate: "Не удалось однозначно сохранить дату выполнения в существующей записи. Проверьте ссылку и раздел даты в истории.",
  confirmLegacyLink: (from: string, to: string) =>
    `Архивная заметка без ID изменилась, и прежнюю привязку нельзя подтвердить. Проверьте файл «${to}». Замените прежнюю ссылку «${from}» в «${TASK_HISTORY_FILE}» на «${to}», затем повторите перенос.`,
  historySaved: (reason: string) => `Запись истории была подтверждена. Строка осталась в текущих задачах. ${reason}`,
  archiveSaved: (path: string, reason: string) => `Файл уже в архиве «${path}». ${reason}`,
  invalidReference: "Не удалось подтвердить ссылку в истории.",
  unconfirmedTaskId: "Не удалось подтвердить ID архивной задачи в истории. Проверьте ссылку и раздел проекта, затем повторите перенос.",
  rowRestored: "Запись в истории изменилась во время переноса. Строка сохранена в текущих задачах. Проверьте историю и повторите перенос.",
  restoreFailed: (path: string) => `Запись в истории изменилась, а строку текущих задач не удалось восстановить. Файл задачи «${path}» сохранён.`,
  failed: "Не удалось завершить перенос в историю. Проверьте текущий список.",
  statisticsUnavailable: "История задач недоступна. Статистика по двум источникам не рассчитана.",
  readLog: "Project Flow Agent: чтение истории задач",
  transferLog: "Project Flow Agent: перенос задачи в историю",
  clean: "Очистить выполненные",
  cleanSuccess: (count: number) => `Файлов перемещено в системную корзину: ${count}.`,
  cleanFailed: "Не удалось очистить выполненные задачи.",
} as const;
export const HISTORY_ICON = "archive";
export const HISTORY_NO_DATE = "Без даты выполнения";
export const HISTORY_HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/u;
export const HISTORY_CHECKBOX = /^\[[xX]\][ \t]+/u;
export const HISTORY_NEW_TASK_PREFIX = "- [x] ";
export const HISTORY_WIKI_LINK = /\[\[([^\]|\r\n]+)(?:\|([^\]\r\n]+))?\]\]/gu;
export const HISTORY_MARKDOWN_DESTINATION = /^\]\([ \t]*(?:<([^>\r\n]+)>|((?:\\.|[^()\s]|\([^()]*\))+))/u;
export const HISTORY_ISO_HEADING = /^\d{4}-\d{2}(?:-\d{2})?$/u;
export const HISTORY_MONTH_HEADING = /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/u;
export const LEGACY_HISTORY_PERIOD = /^(?:Период|Неделя)\s+/iu;
export const LEGACY_HISTORY_RANGE = /^(?:Период|Неделя)\s+(\d{2})\.(\d{2})(?:\.(\d{4}))?\s*[-–—]\s*(\d{2})\.(\d{2})(?:\.(\d{4}))?$/iu;
export const HISTORY_LINE_BREAK = /(\r\n|\n|\r)/u;
export const OBSIDIAN_COMMENT = "%%";
export const FRONTMATTER_START = "---";
export const FRONTMATTER_END = "...";
export const BYTE_ORDER_MARK = /^\uFEFF/u;
export const NON_LINE_BREAK = /[^\r\n]/g;
export const HISTORY_UNKNOWN_PROJECT = "Без проекта";
export const HISTORY_LINK_ESCAPE = /\\([()])/gu;
export const HISTORY_EXTERNAL_LINK = /^(?:[\w+.-]+:|\/\/)/u;
export const MONTH_LENGTH = 7;
