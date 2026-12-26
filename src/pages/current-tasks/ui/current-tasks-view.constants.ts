import { CURRENT_TASKS_FILENAME } from "../model/current-tasks.constants";
import { TODAY_HEADING } from "../model/parse-current-tasks.constants";

export const STATISTICS_SCREEN = "statistics";
export const HISTORY_SCREEN = "history";
export type Subpage = typeof STATISTICS_SCREEN | typeof HISTORY_SCREEN;
export const PREVIOUS_HISTORY_ENTRY = -1;

export const ERROR_COPY = {
  statisticsNavigationFailed: "Не удалось переключить экран статистики.",
  statisticsNavigationLog: "Project Flow Agent: переход между текущими задачами и статистикой",
  historyNavigationFailed: "Не удалось переключить экран истории.",
  historyNavigationLog: "Project Flow Agent: переход между текущими задачами и историей",
  copyPathLog: "Project Flow Agent: копирование пути к заметке",
  duplicateLog: "Project Flow Agent: дублирование задачи",
  periodLog: "Project Flow Agent: изменение дат периода",
  createLog: "Project Flow Agent: создание задачи",
  renameLog: "Project Flow Agent: переименование задачи",
  transferLog: "Project Flow Agent: перенос задачи в другой проект",
  archiveLog: "Project Flow Agent: архивирование задачи",
  sourceMissing: `Заметка «${CURRENT_TASKS_FILENAME}» не найдена в этом хранилище.`,
  sourceUnreadable: `Не удалось прочитать «${CURRENT_TASKS_FILENAME}».`,
  noteOpenFailed: "Не удалось открыть связанную заметку.",
  readLog: "Project Flow Agent: чтение текущих задач",
  openLog: "Project Flow Agent: открытие связанной заметки",
  completionLog: "Project Flow Agent: запись отметки выполнения",
  completionFailed: "Не удалось изменить отметку выполнения. Список обновится.",
  moveLog: "Project Flow Agent: перенос текущей задачи",
  moveFailed: "Не удалось перенести задачу. Список обновится.",
  disbandLog: `Project Flow Agent: расформирование «${TODAY_HEADING}»`,
  reorderLog: "Project Flow Agent: перестановка текущей задачи",
  reorderFailed: "Не удалось изменить порядок задач. Список обновится.",
};
