export const EDIT_SESSIONS_COPY = {
  completed: "У выполненной задачи можно изменить только название.",
  changed: "Задача или уже записанная сессия изменилась. Проверьте текущий список и повторите сохранение.",
  partial: (created: number, linked: number, total: number, isOriginalUpdated: boolean, cause: string) =>
    `Исходная задача: ${isOriginalUpdated ? "изменена" : "ожидает сохранения"}. Дополнительные файлы: ${created} из ${total}. Строки: ${linked} из ${total}. ${cause}`,
} as const;
