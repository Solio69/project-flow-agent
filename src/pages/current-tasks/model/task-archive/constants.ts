export const PROJECT_ARCHIVE = "archive";
export const TASK_ARCHIVE_ICON = "trash-2";

export const TASK_ARCHIVE_COPY = {
  action: "Удалить задачу",
  hint: "Файл переместится в системную корзину",
  title: "Удалить задачу?",
  detail: (title: string) => `Файл «${title}» переместится в системную корзину.`,
  submit: "В корзину",
  saving: "Переносим в корзину…",
  updating: "Обновляем список…",
  archiveMissing: "В проекте не найдена папка archive.",
  failed: "Не удалось удалить задачу. Список обновится.",
  trashUnavailable: "Системная корзина недоступна. Файл сохранён.",
  trashRestoreFailed: (path: string) => `Файл остался в «${path}». Верните его на исходное место перед повтором.`,
  trashStateUnknown: (path: string) => `Не удалось подтвердить, где находится файл «${path}». Проверьте системную корзину.`,
  partial: (path: string) => `Файл «${path}» уже в системной корзине. Повторите обновление списка.`,
} as const;
