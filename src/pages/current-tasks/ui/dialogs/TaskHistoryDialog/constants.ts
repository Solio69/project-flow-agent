import { TASK_ARCHIVE_ICON } from "../../../model/task-archive";
import { HISTORY_COPY, HISTORY_ICON } from "../../../model/task-history";

const { success, failed, cleanSuccess, cleanFailed, finishTransfer } = HISTORY_COPY;

const TRANSFER_ACTION = {
  icon: HISTORY_ICON,
  submit: "Перенести",
  progress: "Перенос…",
  remaining: "Остались в текущих задачах",
  success,
  failed,
};

export const BULK_TRANSFER_DIALOG = {
  ...TRANSFER_ACTION,
  title: "Перенести выполненные в историю?",
  detail: "Выполненные задачи из обоих списков будут перенесены в историю.",
};

export const singleTransferDialog = (title: string) => ({
  ...TRANSFER_ACTION,
  title: "Перенести задачу в историю?",
  detail: `«${title}» будет перенесена в историю.`,
});

export const finishTransferDialog = (title: string) => ({
  ...TRANSFER_ACTION,
  title: `${finishTransfer}?`,
  detail: `«${title}» уже в истории. После проверки записи задача исчезнет из текущего списка.`,
  submit: finishTransfer,
});

export const CLEANUP_DIALOG = {
  icon: TASK_ARCHIVE_ICON,
  title: "Очистить файлы выполненных задач?",
  detail: "В системную корзину переместятся файлы выполненных задач за все периоды, даже если выбран диапазон дат. Очистка затронет только файлы с подтверждёнными записями истории. Записи в истории и статистика сохранятся.",
  submit: "В корзину",
  progress: "Переносим в корзину…",
  remaining: "Очистка остановлена.",
  success: cleanSuccess,
  failed: cleanFailed,
};
