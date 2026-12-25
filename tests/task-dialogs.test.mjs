import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  historyDialogCases, loadTaskComponent, pendingTransfer, renameDialogCases, sessionDialog, taskComponents, taskNameField,
} from "./fixtures/task-ui.mjs";

test("012 повтор по умолчанию выключен и доступен только для новой задачи", async () => {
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
