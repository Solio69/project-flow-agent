# Задачи

## Подготовка

- [x] T001 Сверить ветку и оба макета в `docs/design/current-tasks/`.
- [x] T002 Описать согласованный объём в `specs/006-current-task-names-and-files/spec.md`.

## US1. Название

- [x] T003 [US1] Воспроизвести отказ для крайних пробелов и проверить 200/201 в `tests/scaffold.test.mjs`.
- [x] T004 [US1] Добавить общую нормализацию, счётчик и ошибку в `src/pages/current-tasks/model/task-create/` и `src/pages/current-tasks/ui/dialogs/TaskNameDialog/`.

## US2. Дублирование

- [x] T005 [US2] Проверить выбранное имя, конфликт и повтор в `tests/scaffold.test.mjs`.
- [x] T006 [US2] Подключить общую форму к меню и записи копии в `src/pages/current-tasks/ui/CurrentTasks/` и `src/pages/current-tasks/api/duplicate-current-task.ts`.

## US3. Место файла

- [x] T007 [US3] Воспроизвести неизменный путь и проверить коллизии в `tests/scaffold.test.mjs`.
- [x] T008 [US3] Обновлять путь и строку через `src/pages/current-tasks/api/edit-current-tasks.ts` и `task-file-move.ts`.
- [x] T009 [US3] Сверить правила и перенести выбранные заметки из блока «В работе» в `D:/anastasiaStorage/Проекты/`.

## Завершение

- [x] T010 Сверить обе темы, тесты, сборку и diff. Записать результаты в `verification.md` и `review.md`.
- [x] T011 Передать рабочий diff в существующий чат «Code ревью CODEX».

T003, T005 и T007 предшествуют соответствующим T004, T006 и T008. Подготовка живых заметок проводится после проверки переноса.
