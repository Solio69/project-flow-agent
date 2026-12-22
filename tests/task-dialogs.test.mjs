import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { historyDialogCases, loadTaskComponent, renameDialogCases, taskComponents, taskNameField } from "./fixtures/task-ui.mjs";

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
