import assert from "node:assert/strict";
import { test } from "node:test";
import { archiveReading } from "./fixtures/archive-reading.mjs";
import { completionSafetyCases, systemTrashCase } from "./fixtures/scaffold-data.mjs";
import { openSessionList, sessionActions, sessionCountChanges } from "./fixtures/session-actions.mjs";
import { historyCleanupCase, historyFile } from "./fixtures/task-history.mjs";
import { appendExternalListEdit } from "./fixtures/current-tasks.mjs";
import { externalListEdit, readHeadingCounts } from "./fixtures/current-tasks-markdown.mjs";

const { renamed, inbox, work, other, otherWork, foreign, link, body, request } = sessionActions;

test("012 счётчик проекта обновляется при выполнении и возврате каждой сессии", async (t) => {
  const { fixture: { mounts }, props, task } = await openSessionList(t);
  const { initial, project, steps } = sessionCountChanges;
  const headingCount = () => readHeadingCounts(mounts.at(-1).markup)[project];
  assert.equal(headingCount(), initial);
  for (const { number, isCompleted, expected } of steps) {
    await props().onSetCompleted(task(number), isCompleted);
    assert.equal(headingCount(), expected);
  }
});

test("012 выполнение после ручного удаления номера сессии проверяет обе активные папки", async (t) => {
  const { fixture, props, vault, task, controls } = await openSessionList(t);
  controls.updateLinksAfterRename = false;
  const { activeWithoutNumber } = archiveReading;
  await fixture.activeLeaf.app.fileManager.renameFile(vault.getFileByPath(inbox(1)), activeWithoutNumber);
  controls.markdown = controls.markdown.replace(inbox(1), activeWithoutNumber);
  await vault.create(work(1), foreign);
  await fixture.emitModify();
  await props().onSetCompleted(task(1), true);
  assert.equal(task(1).notePath, sessionActions.archive(3));
  await props().onSetCompleted(task(1), false);
  assert.equal(task(1).notePath, inbox(3));
});

test("012 копия выполненной сессии получает обычное имя без номера и архивного ID", async (t) => {
  const { copiedName, copiedPath, copyTitle, archive } = sessionActions;
  const { props, rows, task } = await openSessionList(t);
  await props().onSetCompleted(task(1), true);
  const result = await props().onDuplicateTask({ task: task(1), title: copiedName });
  assert.ok(result.ok, result.message);
  assert.equal(result.taskPath, copiedPath);
  const copy = rows().find(({ notePath }) => notePath === copiedPath);
  assert.equal(copy.title, copyTitle);
  assert.equal(copy.isRecurring, undefined);
  assert.equal(task(1).notePath, archive(1));
});

test("012 при переносе выполненной сессии в другой проект занятый префикс удлиняется", async (t) => {
  const { archivedElsewhere, extendedElsewhere, marker } = sessionActions;
  const { props, task, transfer, controls, vault } = await openSessionList(t);
  await vault.createFolder(completionSafetyCases.projectArchive);
  await props().onSetCompleted(task(1), true);
  const occupied = await vault.create(archivedElsewhere, foreign);
  const result = await transfer(1);
  assert.ok(result.ok, result.message);
  assert.equal(task(1).notePath, extendedElsewhere);
  assert.ok(controls.markdown.includes(`${link(extendedElsewhere)} ${marker(1)}`));
  await vault.create(otherWork(1), foreign);
  await props().onSetCompleted(task(1), false);
  assert.equal(task(1).notePath, other(2));
  assert.equal(await vault.read(occupied), foreign);
});

test("012 длинное архивное имя ограничено по графемам и обратимо", async (t) => {
  const { longName, unicodeArchive, windowsBase } = sessionActions;
  const { maxWindowsPath, maxNameBytes } = systemTrashCase;
  for (const base of [undefined, windowsBase]) {
    const { props, task, controls } = await openSessionList(t);
    controls.windowsTrashBasePath = base;
    const result = await props().onRenameTask({ task: task(1), title: longName, sourceMarkdown: controls.markdown });
    assert.ok(result.ok, result.message);
    await props().onSetCompleted(task(1), true);
    const { notePath } = task(1);
    assert.match(notePath, unicodeArchive);
    if (base) assert.ok(`${base}/${notePath}`.length <= maxWindowsPath);
    else assert.ok(Buffer.byteLength(notePath.split("/").at(-1)) <= maxNameBytes);
    await props().onSetCompleted(task(1), false);
    assert.equal(task(1).notePath, inbox(1, longName));
  }
});

test("012 внешнее переименование архива важнее устаревшего свойства имени", async (t) => {
  const { externalActive, externalArchive } = sessionActions;
  const { props, task, fixture, vault } = await openSessionList(t);
  await props().onSetCompleted(task(1), true);
  await fixture.activeLeaf.app.fileManager.renameFile(vault.getFileByPath(task(1).notePath), externalArchive);
  await fixture.emitModify();
  assert.equal(task(1).notePath, externalArchive);
  await props().onSetCompleted(task(1), false);
  assert.equal(task(1).notePath, externalActive);
});

test("012 переименование активной сессии убирает свои старые архивные суффиксы", async (t) => {
  const { task, props, controls } = await openSessionList(t);
  const result = await props().onRenameTask({ task: task(1), title: sessionActions.obsoleteName, sourceMarkdown: controls.markdown });
  assert.ok(result.ok, result.message);
  assert.equal(task(1).notePath, inbox(1));
});

test("012 исчерпание всего ID не меняет чужие файлы, свойства и текущий список", async (t) => {
  const { archive, collision } = sessionActions;
  const { task, props, controls, vault } = await openSessionList(t);
  const initial = controls.markdown;
  const occupied = [await vault.create(archive(1), foreign), await vault.create(collision, foreign)];
  await props().onSetCompleted(task(1), true);
  assert.equal(controls.markdown, initial);
  assert.equal(await vault.read(vault.getFileByPath(inbox(1))), body(1));
  for (const file of occupied) assert.equal(await vault.read(file), foreign);
});

test("012 вставка имени с расширением и номерами не дублирует их в наборе", async (t) => {
  const { pastedName, pastedArchive } = sessionActions;
  for (const title of [pastedName, pastedArchive]) {
    const { props } = await openSessionList(t, []);
    const result = await props().onCreateTask({ ...request, title });
    assert.ok(result.ok, result.message);
    assert.equal(result.taskPath, inbox(1));
  }
});

test("012 выполнение после внешнего возврата файла с собственным суффиксом не дублирует ID", async (t) => {
  const { staleSuffixPath, archive } = sessionActions;
  const { props, fixture, vault, task } = await openSessionList(t);
  await fixture.activeLeaf.app.fileManager.renameFile(vault.getFileByPath(inbox(1)), staleSuffixPath);
  await fixture.emitModify();
  assert.equal(task(1).notePath, staleSuffixPath);
  await props().onSetCompleted(task(1), true);
  assert.equal(task(1).notePath, archive(1));
  await props().onSetCompleted(task(1), false);
  assert.equal(task(1).notePath, inbox(1));
});

test("012 имя активной и архивной задачи совпадает с файлом, а ID записан отдельно", async (t) => {
  const { display, archive, marker, collision, oldAlias } = sessionActions;
  const { props, fixture, vault, task, controls } = await openSessionList(t);
  controls.markdown = controls.markdown.replace(link(inbox(1)), `[[${inbox(1)}|${oldAlias}]]`);
  await fixture.emitModify();
  assert.equal(task(1).title, display(1));
  const occupied = await vault.create(archive(1), foreign);
  await props().onSetCompleted(task(1), true);
  assert.equal(task(1).notePath, collision);
  assert.ok(controls.markdown.includes(`[[${collision}]] ${marker(1)}`));
  assert.equal(await vault.read(occupied), foreign);
  await props().onSetCompleted(task(1), false);
  assert.equal(task(1).notePath, inbox(1));
  assert.ok(!controls.markdown.includes(marker(1)));
});

test("012 переименование одной сессии обновляет подпись и обходит занятый номер в работе", async (t) => {
  const { controls, vault, task, rename } = await openSessionList(t);
  const occupied = await vault.create(work(1, renamed), foreign);
  controls.updateLinksAfterRename = false;
  const result = await rename(1);
  assert.ok(result.ok, result.message);
  assert.equal(task(1).notePath, inbox(2, renamed));
  assert.equal(task(1).title, sessionActions.display(2, renamed));
  assert.ok(controls.markdown.includes(link(inbox(2, renamed))));
  assert.equal(await vault.read(occupied), foreign);
  assert.equal(await vault.read(vault.getFileByPath(task(2).notePath)), body(2));
});

test("012 повтор смены проекта восстанавливает ссылку на уже выбранный номер", async (t) => {
  const { otherProject } = sessionActions;
  const { fixture, props, vault, task, controls } = await openSessionList(t);
  const original = task(1);
  const transfer = (pending) => props().onTransferTask({ task: original, projectPath: otherProject, pending });
  await vault.create(otherWork(1), foreign);
  controls.updateLinksAfterRename = false;
  controls.beforeProcess = () => appendExternalListEdit(controls);
  const { pending } = await transfer();
  assert.equal(pending?.taskPath, other(2));
  controls.beforeProcess = undefined;
  assert.equal((await transfer(pending)).ok, true);
  assert.equal(task(1).notePath, other(2));
  assert.ok(controls.markdown.endsWith(externalListEdit));
  assert.deepEqual(fixture.renames, [other(2)]);
});

test("012 смена периода не создаёт сессий, а дублирование даёт одну обычную задачу", async (t) => {
  const { period, copyTitle, single } = sessionActions;
  const { props, task, rows, vault } = await openSessionList(t);
  await props().onReorderTask(task(2), task(1).line);
  assert.equal(rows()[0].id, task(2).id);
  await props().onChangePeriod(period);
  assert.equal(rows().length, 2);
  assert.equal((await props().onCreateTask(single)).taskPath, inbox(3));
  assert.equal(rows().length, 3);
  const result = await props().onDuplicateTask({ task: task(1), title: copyTitle });
  assert.ok(result.ok, result.message);
  assert.equal(rows().length, 4);
  const copy = rows().find(({ notePath }) => notePath === result.taskPath);
  assert.equal(copy.title, copyTitle);
  assert.equal(copy.isRecurring, undefined);
  assert.equal(await vault.read(vault.getFileByPath(inbox(1))), body(1));
});

test("012 поздняя коллизия во второй папке останавливает переименование", async (t) => {
  const { controls, vault, task, rename } = await openSessionList(t);
  const original = controls.markdown;
  const exists = vault.adapter.exists.bind(vault.adapter);
  let isChosen = false;
  vault.adapter.exists = async (path, ...args) => {
    const occupied = await exists(path, ...args);
    if (!isChosen && path === work(1, renamed)) {
      isChosen = true;
      await vault.create(path, foreign);
    }
    return occupied;
  };
  const result = await rename(1);
  assert.ok(isChosen);
  assert.equal(result.ok, false);
  assert.equal(controls.markdown, original);
  assert.equal(task(1).notePath, inbox(1));
  assert.equal(await vault.read(vault.getFileByPath(work(1, renamed))), foreign);
});

test("012 возврат сессии из архива учитывает оба каталога и новое название", async (t) => {
  const { vault, task, props, rename, controls } = await openSessionList(t);
  await props().onSetCompleted(task(1), true);
  const archived = task(1).notePath;
  assert.ok(task(1).completed);
  const occupied = await vault.create(inbox(1, renamed), foreign);
  await vault.create(work(2, renamed), foreign);
  const result = await rename(1);
  assert.ok(result.ok, result.message);
  assert.notEqual(task(1).notePath, archived);
  assert.equal(task(1).notePath, sessionActions.archive(1, renamed));
  await props().onSetCompleted(task(1), false);
  assert.equal(task(1).notePath, inbox(3, renamed));
  assert.equal(task(1).title, sessionActions.display(3, renamed));
  assert.ok(task(1).isRecurring);
  assert.ok(controls.markdown.includes(link(inbox(3, renamed))));
  assert.equal(await vault.read(occupied), foreign);
  assert.equal(task(2).notePath, inbox(2));
});

test("012 перенос между проектами не занимает номер сессии из work другого проекта", async (t) => {
  const { vault, task, transfer, controls } = await openSessionList(t);
  const occupied = await vault.create(otherWork(1), foreign);
  const result = await transfer(1);
  assert.ok(result.ok, result.message);
  assert.equal(task(1).notePath, other(2));
  assert.ok(controls.markdown.includes(link(other(2))));
  assert.equal(await vault.read(occupied), foreign);
  assert.equal(task(2).notePath, inbox(2));
});

test("012 стрелки и расформирование сохраняют подпись при занятом номере", async (t) => {
  for (const isDisband of [false, true]) {
    const { vault, task, props, controls } = await openSessionList(t);
    await props().onMoveTask(task(1));
    assert.equal(task(1).notePath, work(1));
    const occupied = await vault.create(inbox(1), foreign);
    if (isDisband) await props().onDisbandToday();
    else await props().onMoveTask(task(1));
    assert.equal(task(1).notePath, inbox(3));
    assert.equal(task(1).title, sessionActions.display(3));
    assert.ok(controls.markdown.includes(link(inbox(3))));
    assert.equal(await vault.read(occupied), foreign);
    assert.equal(task(2).notePath, inbox(2));
  }
});

test("012 новое создание, две галочки и удаление дают две записи и те же графики после очистки", async (t) => {
  const { fixture, vault, rows, props } = await openSessionList(t, []);
  const { charts, fullBar, twoCompleted } = historyCleanupCase;
  const result = await props().onCreateTask(request);
  assert.ok(result.ok, result.message);
  const [first, second, third] = rows();
  assert.equal(rows().length, request.sessionCount);
  const byId = (task) => rows().find(({ id }) => id === task.id);
  await props().onMoveTask(first);
  await props().onSetCompleted(byId(first), true);
  await props().onSetCompleted(byId(second), true);
  assert.ok((await props().onArchiveTask({ task: byId(third) })).ok);
  const { completedAt } = byId(first);
  const savedTitles = new Set([byId(first).title, byId(second).title]);
  await props().onChangePeriod({ start: completedAt, end: completedAt });
  assert.equal((await props().onMoveToHistory()).moved, 2);
  const history = vault.getFileByPath(historyFile);
  const saved = await vault.read(history);
  const historical = () => props().state.document.historyGroups.flatMap(({ tasks }) => tasks);
  assert.deepEqual(new Set(historical().map(({ id }) => id)), new Set([first.id, second.id]));
  assert.deepEqual(new Set(historical().map((row) => row.title)), savedTitles);
  const readCharts = async () => {
    await props().onOpenStatistics();
    const { markup } = fixture.mounts.at(-1);
    assert.match(markup, twoCompleted);
    const rendered = charts(markup);
    assert.ok(rendered?.includes(fullBar));
    await fixture.activeLeaf.goBack();
    return rendered;
  };
  const before = await readCharts();
  assert.equal((await props().onCleanCompleted()).moved, 2);
  assert.equal(await vault.read(history), saved);
  assert.equal(await readCharts(), before);
});
