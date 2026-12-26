import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  editDialog, historyDialogCases, loadTaskComponent, pendingTransfer, renameDialogCases, sessionDialog, taskComponents,
  taskNameField, transferDialog,
} from "./fixtures/task-ui.mjs";

test("012 перенос объединяет проекты в группу одиночного выбора с отметкой в каждой строке", async () => {
  const { TaskTransferDialog } = await loadTaskComponent(taskComponents.transfer);
  const { selection, radioWithMark } = transferDialog;
  const markup = renderToStaticMarkup(createElement(TaskTransferDialog, { selection }));
  const choices = [...markup.matchAll(radioWithMark)];
  assert.equal(choices.length, selection.destinations.length);
  assert.equal(new Set(choices.map(([, name]) => name)).size, 1);
});

test("012 редактирование показывает настройки повтора только у активных задач", async () => {
  const { RenameTaskDialog } = await loadTaskComponent(taskComponents.rename);
  const { heading, active, existing, completed, completedSession, switchOn, sessionOnly, count } = editDialog;
  const { switchOff, label, save } = sessionDialog;
  const render = (selection) => renderToStaticMarkup(createElement(RenameTaskDialog, { selection }));
  const ordinary = render(active);
  assert.ok(ordinary.includes(heading));
  assert.match(ordinary, switchOff);
  assert.ok(ordinary.includes(save));
  const session = render(existing);
  assert.match(session, switchOn);
  assert.ok(session.includes(sessionOnly));
  assert.ok(!session.includes(count));
  for (const selection of [completed, completedSession]) {
    const markup = render(selection);
    assert.ok(markup.includes(heading));
    assert.ok(!markup.includes(label));
  }
});

test("012 повтор по умолчанию выключен при создании и недоступен при дублировании", async () => {
  const { CreateTaskDialog } = await loadTaskComponent(taskComponents.create);
  const { project, duplicate, label, switchOff, save } = sessionDialog;
  const render = (props) => renderToStaticMarkup(createElement(CreateTaskDialog, { project, ...props }));
  const initial = render();
  assert.match(initial, switchOff);
  assert.ok(initial.includes(label));
  assert.ok(initial.includes(save));
  assert.ok(!render({ duplicate }).includes(label));
});

test("012 значок повтора виден у сессии в обоих блоках и отсутствует у обычной задачи", async () => {
  const { Task } = await loadTaskComponent(taskComponents.task);
  const { task, marker } = sessionDialog;
  const render = (isToday, isRecurring) =>
    renderToStaticMarkup(createElement(Task, { task: { ...task, isRecurring }, isToday }));
  for (const isToday of [false, true]) {
    assert.match(render(isToday, true), marker);
    assert.doesNotMatch(render(isToday, false), marker);
  }
});

test("011 при частичном переносе строка сохраняет ссылку и предлагает завершение вместо снятия отметки", async () => {
  const { Task } = await loadTaskComponent(taskComponents.task);
  const { task, action, lockedCheckbox, noteLink } = pendingTransfer;
  const render = (isHistoryTransferPending) => renderToStaticMarkup(createElement(Task, {
    task: { ...task, isHistoryTransferPending },
    onSetCompleted: async () => {},
    onRequestHistory: () => {},
  }));
  const pending = render(true);
  assert.match(pending, lockedCheckbox);
  assert.match(pending, noteLink);
  assert.ok(pending.includes(action));
  const ordinary = render(false);
  assert.doesNotMatch(ordinary, lockedCheckbox);
  assert.ok(!ordinary.includes(action));
});

test("011 форма переименования показывает название для архивного ID и имя файла для обычных заметок", async () => {
  const { RenameTaskDialog } = await loadTaskComponent(taskComponents.rename);
  for (const { selection, expectedTitle } of renameDialogCases) {
    const markup = renderToStaticMarkup(createElement(RenameTaskDialog, { selection }));
    assert.equal(markup.match(taskNameField)?.[1], expectedTitle, selection.task.notePath);
  }
});

test("011 история различает подтверждения одиночного переноса, массового переноса и очистки", async () => {
  const { TaskHistoryDialog } = await loadTaskComponent(taskComponents.history);
  for (const { props, heading, detail, submit } of historyDialogCases) {
    const markup = renderToStaticMarkup(createElement(TaskHistoryDialog, props));
    assert.ok(markup.includes(heading), heading);
    assert.ok(markup.includes(detail), detail);
    assert.ok(markup.includes(`>${submit}</button>`), submit);
  }
});
