import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { cloneElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTaskComponent, taskComponents } from "./fixtures/task-ui.mjs";
import { recurringCreation } from "./fixtures/task-creation-sessions.mjs";
import { archiveReading } from "./fixtures/archive-reading.mjs";
import {
  historyActiveFilenameCase, historyCleanupCase, historyDateConflictCase, historyFile, historyScreen, historyTaskLine, historyTransferCase,
  legacyRecordedTask, markedHistoryCase, recordedTask, reusedArchiveCase,
} from "./fixtures/task-history.mjs";
import { appendExternalListEdit, createClipboardFixture, createCurrentTasksFixture } from "./fixtures/current-tasks.mjs";
import {
  createTaskAlreadyToday, createTaskMarkdown, danglingCreateTaskMarkdown, danglingHeadingTaskMarkdown, duplicateCases,
  aliasedBlogTasks, ambiguousCompletion, ambiguousMoveCases, completedBeforeAnnotation, completedMove, completionAcrossAnnotation, completionAlongsideAnnotation,
  completionArchiveRoundTrip, completionBeforeBrokenHeading, completionCases, completionOrderCases, completionWithOneActiveTask,
  commentedProjectOrder,
  completeTodayCase, completionDateDisplay, completionOriginUpdate, completionWithShortLink, completionWithTwoTasks, disbandTodayCase, duplicatedCompletion, externalListEdit,
  legacyArchivedToday, legacyRootCompletion, legacyTodayCompletionOrder, standardCompletionArchive,
  moveAfterComment, moveCases, moveWithDuplicatePeriod, moveWithReference, obsoleteTasks, propertyTasks,
  periodChange, periodWithYamlBlock, projectHeadingCountCase, readOnlyPeriodCases, renameWithAlias, renameWithoutAliasCases,
  reorderCases, reorderInsideEdgeText, reorderedBlogPanels, reorderWithEdgeText, repeatedBlogPanels,
  taskWithTitlePrefix, transferTaskCases,
  archiveTaskCases, lateCompletionDateUpdate, readHeadingCounts, transferWithAmbiguousToday, transferWithShortLink,
} from "./fixtures/current-tasks-markdown.mjs";
import {
  createTaskCase, moveCompletedRowToBlog, systemTrashCase,
  aliasedBlogExpected, collapsedProjectSettings, completedVisibilityCases, completionArchiveCase, completionFeedback, completionSafetyCases, currentTasksExpected, differentTaskNoteMarkdown, iconizeFixture,
  moveFeedback, moveProjectConflict, notePathCopy, projectLinkCase, reorderTasks, repeatedProjectPanels, sourceNotePaths, taskCheckboxLabel, taskCompletionOrder, taskGripWithIcon, taskNoteMarkdown, tasksDesign,
  activeTaskOrder, archiveTaskCase, existingPluginSettings, longTrashNameCases, renameTaskCase, statisticsButton, statisticsNavigation, taskFileMove, taskTitleBoundary, transferTaskCase, visiblePluginSettings, visibleTaskOrderBeforeWrite, watchFixture,
} from "./fixtures/scaffold-data.mjs";

const project = fileURLToPath(new URL("../", import.meta.url));
const {
  buildScript, scriptFiles, environmentFile, environmentVariable, configuredWatchOption,
  explicitWatchOption, obsidianDirectory, expectedConfigDirectory, pluginsDirectory,
  pluginId, markerFile, scriptFile, manifestFile, styleFile, expectedViewType,
  expectedThemeVariable, originalHeadingContent, probe, componentPath,
} = watchFixture;
const {
  viewTitle, viewHeading, legacyTask, legacyProject, todayGroup, missingNote, obsoleteGroup,
  taskId, projectAlias, projectLink, missingProject, missingSource, noteOpenFailed,
} = currentTasksExpected;
const { note: projectLinkNote, middleButton, rightButton } = projectLinkCase;
const config = join(project, buildScript);
const { stagedPrefix, stagedPath, maxWindowsPath, maxNameBytes, withBom } = systemTrashCase;
const { charts, fullBar, unrelatedPath, taskRows, draftLink, twoCompleted } = historyCleanupCase;

function currentProps(mounts) {
  return mounts.at(-1).element.props;
}

function currentTask(mounts, path) {
  return currentRows(mounts).find(({ notePath }) => !path || notePath === path);
}

function currentRows(mounts) {
  return currentProps(mounts).state.document.groups.flatMap(({ tasks }) => tasks);
}

function historyRows(mounts) {
  return currentProps(mounts).state.document.historyGroups.flatMap(({ tasks }) => tasks);
}

async function openCompletedSafetyCase(t, markdown = transferTaskCases[0].markdown) {
  const fixture = await openTasksFixture(t, markdown);
  const { mounts, controls, activeLeaf } = fixture;
  controls.taskMarkdown = completionArchiveCase.body;
  await currentProps(mounts).onSetCompleted(currentTask(mounts, renameTaskCase.oldPath), true);
  const task = currentTask(mounts, completionArchiveCase.completedPath);
  assert.ok(task?.completed);
  return { ...fixture, vault: activeLeaf.app.vault, task };
}

async function interruptHistoryWrite({ controls, mounts, task }) {
  const original = controls.beforeProcess;
  controls.beforeProcess = () => { throw new Error(historyTransferCase.beforeFailure); };
  try {
    const { moved, failures } = await currentProps(mounts).onMoveToHistory(task);
    assert.equal(moved, 0);
    assert.equal(failures.length, 1);
  } finally {
    controls.beforeProcess = original;
  }
}

test("012 автозамена ссылок Obsidian не переписывает старую историю при смене имени нового файла", async (t) => {
  const { current } = archiveReading;
  const { props, controls, history, mounts, vault } = await openHistoryFixture(t, current);
  const { path, earlierHistory } = reusedArchiveCase;
  const { renamedCompletedPath } = completionArchiveCase;
  controls.beforeRenameLinks = () => vault.process(history, (text) => text.replaceAll(path, renamedCompletedPath));
  const [task] = currentRows(mounts);
  const result = await props().onRenameTask({ task, title: renameTaskCase.newTitle, sourceMarkdown: controls.markdown });
  assert.ok(result.ok, result.message);
  assert.equal(await vault.read(history), earlierHistory);
  assert.equal(currentTask(mounts, renamedCompletedPath).id, task.id);
  assert.equal(historyRows(mounts)[0].notePath, undefined);
});

test("012 восстановление пропущенного дня на повторном пути выбирает строку по полному ID", async (t) => {
  const { missingSecondDay, earlierDay, day, id, earlierId, earlierHistory } = reusedArchiveCase;
  const { props, history, vault, mounts } = await openHistoryFixture(t, {
    ...archiveReading.current, historyMarkdown: missingSecondDay,
  });
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 1, JSON.stringify(result.failures));
  assert.ok((await vault.read(history)).startsWith(earlierHistory));
  const records = historyRows(mounts);
  assert.equal(records.length, 2);
  assert.equal(records.find((entry) => entry.id === earlierId)?.completedAt, earlierDay);
  const current = records.find((entry) => entry.id === id);
  assert.equal(current?.completedAt, day);
  assert.equal(current?.isCompletionRecorded, true);
});

test("012 текущая строка без маркера не даёт удалить новый файл на повторно занятом пути", async (t) => {
  const { mounts, vault, props } = await openHistoryFixture(t, archiveReading.legacyPlain);
  const [task] = currentRows(mounts);
  assert.equal(task.id, undefined);
  assert.equal((await props().onMoveToHistory()).moved, 0);
  assert.ok(vault.getFileByPath(reusedArchiveCase.path));
});

test("012 латинское слово после тире остаётся частью обычного имени", async (t) => {
  const { literalTitle, literalArchive } = archiveReading;
  const [{ unchecked, originalPath }] = completionArchiveRoundTrip;
  const { mounts, controls, note } = await openTasksFixture(t, unchecked, { taskNotePath: originalPath });
  const task = currentTask(mounts);
  const result = await currentProps(mounts).onRenameTask({ task, title: literalTitle, sourceMarkdown: controls.markdown });
  assert.ok(result.ok, result.message);
  await completeFirstTask(mounts);
  assert.equal(note.path, literalArchive);
  const completed = currentTask(mounts);
  assert.equal(completed.id, task.id);
  assert.equal((await currentProps(mounts).onMoveToHistory(completed)).moved, 1);
  assert.equal(historyRows(mounts)[0].title, literalTitle);
});

test("012 две прежние ссылки без ID открывают одну заметку и дают одно выполнение", async (t) => {
  const { legacyPair, period, oneCompleted } = archiveReading;
  const { mounts, props, openedNotes } = await openHistoryFixture(t, legacyPair);
  const records = historyRows(mounts);
  assert.equal(records.length, 2);
  for (const entry of records) {
    assert.equal(entry.notePath, reusedArchiveCase.path);
    assert.equal(entry.id, undefined);
  }
  await props().onChangePeriod(period);
  await props().onOpenStatistics();
  assert.match(mounts.at(-1).markup, oneCompleted);
  await props().onOpenHistory();
  await props().onOpenHistoryNote(records[1].link, true, records[1]);
  assert.deepEqual(openedNotes, [reusedArchiveCase.path]);
});

test("012 история двух ID по одному адресу сохраняет оба графика после очистки", async (t) => {
  const { transferred, period } = archiveReading;
  const { mounts, props, activeLeaf, history, vault } = await openHistoryFixture(t, transferred);
  await props().onChangePeriod(period);
  const renderCharts = async () => {
    await props().onOpenStatistics();
    const { markup } = mounts.at(-1);
    assert.match(markup, twoCompleted);
    const result = charts(markup);
    assert.ok(result?.includes(fullBar));
    await activeLeaf.goBack();
    return result;
  };
  const before = await renderCharts();
  assert.equal((await props().onCleanCompleted()).moved, 1);
  assert.equal(await vault.read(history), transferred.historyMarkdown);
  assert.equal(await renderCharts(), before);
  assert.ok(historyRows(mounts).every(({ notePath }) => !notePath));
});

test("012 длинное имя обычной задачи сокращается без ID и восстанавливается после возврата", async (t) => {
  const { longActivePath, longArchive, windowsBase } = archiveReading;
  const [, { unchecked, originalPath }] = completionArchiveRoundTrip;
  const list = unchecked.replace(originalPath, longActivePath);
  const { mounts, note, controls } = await openTasksFixture(t, list, { taskNotePath: longActivePath });
  controls.windowsTrashBasePath = windowsBase;
  await completeFirstTask(mounts);
  assert.match(note.path, longArchive);
  assert.ok(`${windowsBase}/${note.path}`.length <= maxWindowsPath);
  assert.ok(controls.markdown.includes(completionArchiveCase.completedLink(note.path)));
  await currentProps(mounts).onSetCompleted(currentTask(mounts), false);
  assert.equal(note.path, longActivePath);
});

test("012 обычная задача пересчитывает суффикс при переименовании и смене проекта", async (t) => {
  const { mounts, task, vault, controls } = await openCompletedSafetyCase(t);
  const { renamedCompletedPath, occupiedRenamedPath, occupiedOtherPath } = completionArchiveCase;
  const { projectArchive, foreignMarkdown, movedCompletedPath } = completionSafetyCases;
  const { oldTitle, newTitle } = renameTaskCase;
  const rename = (title) => currentProps(mounts).onRenameTask({
    task: currentRows(mounts).find(({ id }) => id === task.id), title, sourceMarkdown: controls.markdown,
  });
  const local = await vault.create(renamedCompletedPath, foreignMarkdown);
  assert.equal((await rename(newTitle)).taskPath, occupiedRenamedPath);
  assert.equal((await rename(oldTitle)).taskPath, task.notePath);
  await vault.createFolder(projectArchive);
  const remote = await vault.create(movedCompletedPath, foreignMarkdown);
  const result = await currentProps(mounts).onTransferTask({
    task: currentTask(mounts, task.notePath), projectPath: transferTaskCase.projectPath,
  });
  assert.ok(result.ok, result.message);
  const moved = currentTask(mounts, occupiedOtherPath);
  assert.equal(moved.id, task.id);
  await currentProps(mounts).onSetCompleted(moved, false);
  assert.equal(currentTask(mounts, transferTaskCase.taskPath).id, task.id);
  assert.equal(await vault.read(local), foreignMarkdown);
  assert.equal(await vault.read(remote), foreignMarkdown);
});

test("012 чтение по полному пути переживает запаздывание индекса и кэша после миграции", async (t) => {
  const { current, earlierBody } = archiveReading;
  const { path, id, earlierId } = reusedArchiveCase;
  const { activeLeaf, props, vault, emitModify, mounts } = await openHistoryFixture(t, current);
  const { metadataCache } = activeLeaf.app;
  const resolve = metadataCache.getFirstLinkpathDest.bind(metadataCache);
  metadataCache.getFirstLinkpathDest = (link, from) => link === path ? null : resolve(link, from);
  await emitModify();
  assert.equal(currentTask(mounts, path)?.id, id);
  const cachedRead = vault.cachedRead.bind(vault);
  vault.cachedRead = (file) => file.path === path ? earlierBody : cachedRead(file);
  await emitModify();
  assert.equal(currentTask(mounts, path)?.id, id);
  const [record] = historyRows(mounts);
  assert.equal(record.id, earlierId);
  assert.equal(record.notePath, undefined);
  assert.equal(props().state.document.isHistoryUnavailable, undefined);
});

test("012 новая строка и её история читаются при устаревших снимках обеих заметок", async (t) => {
  const { current, transferred } = archiveReading;
  const { path, id } = reusedArchiveCase;
  const { props, vault, emitModify, mounts } = await openHistoryFixture(t, transferred);
  const { sourcePath } = props().state.document;
  const cachedRead = vault.cachedRead.bind(vault);
  vault.cachedRead = (file) => {
    if (file.path === sourcePath) return current.markdown;
    if (file.path === historyFile) return current.historyMarkdown;
    return cachedRead(file);
  };
  await emitModify();
  assert.equal(currentRows(mounts).length, 0);
  const [first, second] = historyRows(mounts);
  assert.equal(first.notePath, undefined);
  assert.equal(second?.id, id);
  assert.equal(second.notePath, path);
});

test("012 старый обработчик истории не открывает другую задачу по тому же пути", async (t) => {
  const { props, controls, openedNotes, mounts } = await openHistoryFixture(t, archiveReading.previous);
  await props().onOpenHistory();
  const [entry] = historyRows(mounts);
  assert.equal(entry.notePath, reusedArchiveCase.path);
  controls.taskMarkdown = reusedArchiveCase.body;
  await props().onOpenHistoryNote(entry.link, true, entry);
  assert.deepEqual(openedNotes, []);
});

test("012 предыдущая историческая запись по тому же пути не блокирует переименование новой задачи", async (t) => {
  const { props, controls, mounts } = await openHistoryFixture(t, archiveReading.current);
  const [task] = currentRows(mounts);
  const result = await props().onRenameTask({ task, title: renameTaskCase.newTitle, sourceMarkdown: controls.markdown });
  assert.ok(result.ok, result.message);
  assert.equal(result.taskPath, completionArchiveCase.renamedCompletedPath);
  assert.equal(historyRows(mounts)[0].notePath, undefined);
});

test("012 замена файла во время чтения новой ссылки истории не оставляет доступ к чужой задаче", async (t) => {
  const { path, body, history: historyMarkdown, foreignBody, id } = markedHistoryCase;
  const { mounts, controls, vault, history, emitModify } = await openHistoryFixture(t, {
    markdown: historyTransferCase.after,
  });
  const file = await vault.create(path, body);
  await vault.process(history, () => historyMarkdown);
  const reading = Promise.withResolvers();
  const proceed = Promise.withResolvers();
  controls.afterTaskSnapshot = (note) => {
    if (note !== file) return;
    controls.afterTaskSnapshot = undefined;
    reading.resolve();
    return proceed.promise;
  };
  const earlier = emitModify(history);
  await reading.promise;
  await vault.process(file, () => foreignBody);
  await emitModify(file);
  proceed.resolve();
  await earlier;
  await new Promise(setImmediate);
  const [record] = historyRows(mounts);
  assert.equal(record.id, id);
  assert.equal(record.notePath, undefined);
});

test("012 прежняя историческая ссылка без ID остаётся доступной до подмены заметки", async (t) => {
  const { mounts, controls, note, props, emitModify } = await openHistoryFixture(t, archiveReading.legacy);
  assert.equal(historyRows(mounts)[0].notePath, reusedArchiveCase.path);
  assert.equal((await props().onCleanCompleted()).moved, 0);
  controls.taskMarkdown = reusedArchiveCase.body;
  await emitModify(note);
  const [record] = historyRows(mounts);
  assert.equal(record.id, undefined);
  assert.equal(record.notePath, undefined);
  assert.equal((await props().onCleanCompleted()).moved, 0);
});

test("012 обычная задача сохраняет имя при выполнении и получает суффикс только при коллизии", async (t) => {
  const { completedPath, occupiedCompletedPath, completedLink, body } = completionArchiveCase;
  const { oldPath, oldTitle } = renameTaskCase;
  const { foreignMarkdown } = completionSafetyCases;
  for (const isOccupied of [false, true]) {
    const { mounts, controls, activeLeaf } = await openTasksFixture(t, transferTaskCases[0].markdown);
    const { vault } = activeLeaf.app;
    controls.taskMarkdown = body;
    const foreign = isOccupied && await vault.create(completedPath, foreignMarkdown);
    const target = isOccupied ? occupiedCompletedPath : completedPath;
    await currentProps(mounts).onSetCompleted(currentTask(mounts, oldPath), true);
    assert.ok(controls.markdown.includes(completedLink(target)), controls.markdown);
    const task = currentTask(mounts, target);
    assert.equal(task.id, taskId);
    if (!isOccupied) assert.equal(task.title, oldTitle);
    await currentProps(mounts).onSetCompleted(task, false);
    assert.equal(currentTask(mounts, oldPath).title, oldTitle);
    if (foreign) assert.equal(await vault.read(foreign), foreignMarkdown);
  }
});

test("011 частичный перенос восстанавливает статус и блокирует изменения из устаревшей формы", async (t) => {
  const fixture = await openCompletedSafetyCase(t);
  const { mounts, task, controls, vault, notices, trashed, leaves, ribbonClick } = fixture;
  const before = currentProps(mounts);
  const source = controls.markdown;
  await vault.createFolder(completionSafetyCases.projectArchive);
  await interruptHistoryWrite(fixture);
  const history = vault.getFileByPath(historyFile);
  const saved = await vault.read(history);
  const initialNote = await vault.read(vault.getFileByPath(task.notePath));
  const renamed = await before.onRenameTask({ task, title: renameTaskCase.newTitle, sourceMarkdown: source });
  assert.equal(renamed.ok, false);
  assert.equal((await before.onTransferTask({ task, projectPath: transferTaskCase.projectPath })).ok, false);
  assert.equal((await currentProps(mounts).onTransferTask({
    task: { ...task, completed: false }, projectPath: transferTaskCase.projectPath,
  })).ok, false);
  assert.equal((await before.onArchiveTask({ task })).ok, false);
  await before.onSetCompleted(task, false);
  assert.match(notices.at(-1), completionSafetyCases.finishTransferMessage);
  assert.equal(controls.markdown, source);
  assert.equal(await vault.read(history), saved);
  assert.equal(await vault.read(vault.getFileByPath(task.notePath)), initialNote);
  assert.equal(trashed.length, 0);

  await leaves.pop().view.onClose();
  await ribbonClick();
  const pending = currentTask(mounts, task.notePath);
  assert.equal(pending.isHistoryTransferPending, true);
  assert.equal((await currentProps(mounts).onMoveToHistory(pending)).moved, 1);
  assert.equal(await vault.read(history), saved);
  assert.equal(currentTask(mounts, task.notePath), undefined);
});

test("011 завершение из устаревшего диалога не создаёт исчезнувшую запись истории", async (t) => {
  const fixture = await openCompletedSafetyCase(t);
  const { mounts, task, controls, vault } = fixture;
  await interruptHistoryWrite(fixture);
  const history = vault.getFileByPath(historyFile);
  const source = controls.markdown;
  const selection = { ...task, isHistoryTransferPending: true };
  await vault.process(history, () => "");
  const result = await currentProps(mounts).onMoveToHistory(selection);
  assert.equal(result.moved, 0);
  assert.equal(result.failures.length, 1);
  assert.equal(await vault.read(history), "");
  assert.equal(controls.markdown, source);
});

test("011 спорная ссылка, проект и даты оставляют историю и текущую строку на месте", async (t) => {
  for (const changeHistory of completionSafetyCases.historyTransferConflictVariants) {
    const fixture = await openCompletedSafetyCase(t);
    const { mounts, task, controls, vault, emitModify } = fixture;
    await interruptHistoryWrite(fixture);
    const selected = currentTask(mounts, task.notePath);
    assert.equal(selected.isHistoryTransferPending, true);
    const history = vault.getFileByPath(historyFile);
    const source = controls.markdown;
    const original = await vault.read(history);
    const changed = changeHistory(original, task);
    assert.notEqual(changed, original);
    await vault.process(history, () => changed);
    await emitModify(history);
    assert.equal(currentTask(mounts, task.notePath).isHistoryTransferPending, undefined);
    assert.equal((await currentProps(mounts).onArchiveTask({ task })).ok, false);
    const result = await currentProps(mounts).onMoveToHistory(selected);
    assert.equal(result.moved, 0);
    assert.equal(result.failures.length, 1);
    assert.equal(await vault.read(history), changed);
    assert.equal(controls.markdown, source);
  }
});

test("011 повтор из старого снимка сохраняет строку при смене подтверждённой даты", async (t) => {
  const fixture = await openCompletedSafetyCase(t);
  const { mounts, task, controls, vault, emitModify } = fixture;
  await interruptHistoryWrite(fixture);
  const before = currentProps(mounts);
  const selected = currentTask(mounts, task.notePath);
  const source = controls.markdown;
  const history = vault.getFileByPath(historyFile);
  const changed = await vault.process(history, (markdown) => completionSafetyCases.changeConfirmedDate(markdown, task));
  assert.equal((await before.onMoveToHistory(selected)).moved, 0);
  assert.equal(controls.markdown, source);
  assert.equal(await vault.read(history), changed);

  await emitModify(history);
  const latest = currentTask(mounts, task.notePath);
  assert.equal(latest.isHistoryTransferPending, true);
  assert.equal((await currentProps(mounts).onMoveToHistory(latest)).moved, 1);
  assert.equal(await vault.read(history), changed);
});

test("011 пакет завершает частичный перенос и отдельно переносит соседа с тем же старым псевдонимом", async (t) => {
  const fixture = await openCompletedSafetyCase(t);
  const { mounts, task, controls, vault, emitModify } = fixture;
  await interruptHistoryWrite(fixture);
  const { historyNeighborPath: notePath, historyNeighborTitle, completedRow, historyRow, writeDatedNeighbor } = completionSafetyCases;
  await vault.create(notePath, writeDatedNeighbor(task.completedAt));
  controls.markdown = controls.markdown.replace(completedRow,
    (row) => `${row}\n${historyRow({ notePath, title: task.title })}`);
  await emitModify();
  assert.equal(currentTask(mounts, notePath).isHistoryTransferPending, undefined);
  assert.equal(currentTask(mounts, task.notePath).isHistoryTransferPending, true);
  const { moved, failures } = await currentProps(mounts).onMoveToHistory();
  assert.equal(moved, 2, JSON.stringify(failures));
  assert.equal(failures.length, 0);
  const records = currentProps(mounts).state.document.historyGroups.flatMap(({ tasks }) => tasks);
  assert.deepEqual(Array.from(records, ({ title }) => title), [task.title, historyNeighborTitle]);
  assert.equal(new Set(records.map(({ id }) => id)).size, 2);
  assert.equal(currentTask(mounts, task.notePath), undefined);
  assert.equal(currentTask(mounts, notePath), undefined);
});

test("011 чужой ID в именном архивном файле блокирует строку и команды после обновления", async (t) => {
  const { task, mounts, controls, vault, emitModify, trashed } = await openCompletedSafetyCase(t);
  const { foreignMarkdown, projectArchive } = completionSafetyCases;
  await vault.createFolder(projectArchive);
  const file = vault.getFileByPath(task.notePath);
  controls.taskMarkdown = foreignMarkdown;
  await emitModify(file);
  const state = currentProps(mounts);
  const row = currentRows(mounts).find(({ line }) => line === task.line);
  const foreign = { ...task, id: completionSafetyCases.foreignId };
  assert.equal((await state.onArchiveTask({ task: foreign })).ok, false);
  assert.equal((await state.onRenameTask({ task: foreign, title: renameTaskCase.newTitle, sourceMarkdown: controls.markdown })).ok, false);
  assert.equal((await state.onTransferTask({ task: foreign, projectPath: transferTaskCase.projectPath })).ok, false);
  assert.equal(row.id, undefined);
  assert.equal(row.notePath, undefined);
  assert.equal(await vault.read(vault.getFileByPath(task.notePath)), foreignMarkdown);
  assert.deepEqual(trashed, []);
});

test("011 очистка защищает вложенную выполненную строку и активную Markdown-ссылку", async (t) => {
  for (const row of completionSafetyCases.currentRowVariants) {
    const { task, mounts, controls, vault, emitModify, trashed } = await openCompletedSafetyCase(t);
    const source = controls.markdown;
    assert.equal((await currentProps(mounts).onMoveToHistory(task)).moved, 1);
    controls.markdown = source.replace(completionSafetyCases.completedRow, row(task));
    assert.notEqual(controls.markdown, source);
    await emitModify();
    assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 0);
    assert.ok(vault.getFileByPath(task.notePath));
    assert.deepEqual(trashed, []);
  }
});

test("011 очистка учитывает конфликт ID со старой архивной заметкой", async (t) => {
  const { task, mounts, vault, emitModify, trashed } = await openCompletedSafetyCase(t);
  assert.equal((await currentProps(mounts).onMoveToHistory(task)).moved, 1);
  const { legacySibling, withLegacySibling } = completionSafetyCases;
  const legacy = await vault.create(legacySibling, taskNoteMarkdown);
  const history = vault.getFileByPath(historyFile);
  await vault.process(history, withLegacySibling);
  await emitModify(history);
  assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 0);
  assert.ok(vault.getFileByPath(task.notePath));
  assert.equal(vault.getFileByPath(legacySibling), legacy);
  assert.deepEqual(trashed, []);
});

test("011 возврат завершённой задачи убирает прежний псевдоним и показывает действительное имя", async (t) => {
  const [, { unchecked }] = completionArchiveRoundTrip;
  for (const isExplicit of [false, true]) {
    const markdown = isExplicit ? unchecked : unchecked.replace(completionSafetyCases.completedWikiWithoutAlias, "");
    const { task, mounts, controls } = await openCompletedSafetyCase(t, markdown);
    await currentProps(mounts).onSetCompleted(task, false);
    const active = currentTask(mounts, renameTaskCase.oldPath);
    const { ok } = await currentProps(mounts).onRenameTask({
      task: active, title: renameTaskCase.newTitle, sourceMarkdown: controls.markdown,
    });
    assert.equal(ok, true);
    const { title } = currentTask(mounts, renameTaskCase.newPath);
    assert.equal(title, renameTaskCase.newTitle);
  }
});

test("012 история сохраняет фактическое имя после очистки при вручную добавленном псевдониме", async (t) => {
  const { task, mounts, controls, vault, emitModify } = await openCompletedSafetyCase(t);
  const { editedAlias } = completionSafetyCases;
  controls.markdown = controls.markdown.replace(`[[${task.notePath}]]`, `[[${task.notePath}|${editedAlias}]]`);
  await emitModify();
  const latest = currentTask(mounts, task.notePath);
  assert.equal((await currentProps(mounts).onMoveToHistory(latest)).moved, 1);
  assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 1);
  const saved = await vault.read(vault.getFileByPath(historyFile));
  assert.ok(saved.includes(historyTaskLine(task.notePath, task.id)));
  assert.ok(!saved.includes(editedAlias));
  const [record] = historyRows(mounts);
  assert.equal(record.title, task.title);
  assert.equal(record.notePath, undefined);
});

async function openHistoryWithLink(t, link) {
  const fixture = await openCompletedSafetyCase(t);
  const { task, mounts, vault, emitModify } = fixture;
  assert.equal((await currentProps(mounts).onMoveToHistory(task)).moved, 1);
  const history = vault.getFileByPath(historyFile);
  const file = vault.getFileByPath(task.notePath);
  await vault.process(history, (text) => text.replace(task.notePath, link));
  await emitModify(history);
  const row = () => historyRows(mounts)[0];
  assert.equal(row().notePath, task.notePath);
  return { ...fixture, file, history, row };
}

test("012 полный исторический путь без расширения блокирует чужой ID", async (t) => {
  const { historyLink, foreignMarkdown } = completionSafetyCases;
  const { task, controls, file, emitModify, row } = await openHistoryWithLink(t, historyLink);
  controls.taskMarkdown = foreignMarkdown;
  await emitModify(file);
  assert.equal(row().notePath, undefined);
  assert.equal(row().id, task.id);
});

test("012 старая короткая ссылка блокирует подмену, а _archive остаётся доступен для чтения", async (t) => {
  const { historyShortLink, legacyHistoryPath, foreignMarkdown } = completionSafetyCases;
  const { day, after } = historyTransferCase;
  for (const taskNotePath of [completionArchiveCase.legacyCompletedPath, legacyHistoryPath]) {
    const historyMarkdown = legacyRecordedTask(day, historyShortLink, renameTaskCase.oldTitle);
    const { controls, props, note, emitIndexed, emitModify } = await openHistoryFixture(t, {
      taskNotePath, markdown: after, historyMarkdown,
    });
    const row = () => props().state.document.historyGroups[0].tasks[0];
    await emitIndexed(historyShortLink, note);
    assert.equal(row().notePath, taskNotePath);
    assert.equal(row().id, historyShortLink);
    assert.equal((await props().onCleanCompleted()).moved, 0);
    controls.taskMarkdown = foreignMarkdown;
    await emitModify(note);
    assert.equal(row().notePath, undefined);
    assert.equal(row().title, renameTaskCase.oldTitle);
    assert.equal(row().id, historyShortLink);
  }
});

test("011 очистка подтверждает полные вики-пути без расширения и сохраняет запись", async (t) => {
  const { historyLink, historyProjectLink } = completionSafetyCases;
  const { task, mounts, vault, history, emitModify, row, trashed } = await openHistoryWithLink(t, historyLink);
  await vault.process(history, (text) => text.replace(projectLinkCase.note.notePath, historyProjectLink));
  await emitModify(history);
  const saved = await vault.read(history);
  assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 1);
  assert.deepEqual(trashed.map(({ path }) => path), [task.notePath]);
  assert.equal(await vault.read(history), saved);
  assert.equal(row().notePath, undefined);
  assert.equal(row().id, task.id);
  assert.equal(row().title, task.title);
});

test("011 повтор удаления не убирает строку с изменённым псевдонимом", async (t) => {
  const [{ markdown }] = archiveTaskCases;
  const { mounts, controls, emitModify, trashed } = await openTasksFixture(t, markdown);
  const task = currentTask(mounts, renameTaskCase.oldPath);
  controls.beforeProcess = () => appendExternalListEdit(controls);
  const { pending } = await currentProps(mounts).onArchiveTask({ task });
  assert.ok(pending);
  controls.beforeProcess = undefined;
  controls.markdown = controls.markdown.replace(completionSafetyCases.completedWikiWithoutAlias, completionSafetyCases.aliasSuffix);
  const changed = controls.markdown;
  await emitModify();
  assert.equal((await currentProps(mounts).onArchiveTask({ task, pending })).ok, false);
  assert.equal(controls.markdown, changed);
  assert.equal(trashed.length, 1);
});

test("011 повтор переноса не дублирует прежнюю ссылку после внешней смены проекта", async (t) => {
  const { task, mounts, controls, vault, activeLeaf, emitModify } = await openCompletedSafetyCase(t);
  controls.beforeProcess = () => { throw new Error(historyTransferCase.beforeFailure); };
  const { moved, failures } = await currentProps(mounts).onMoveToHistory(task);
  assert.equal(moved, 0);
  assert.equal(failures.length, 1);
  const history = vault.getFileByPath(historyFile);
  const saved = await vault.read(history);
  controls.beforeProcess = undefined;
  controls.updateLinksAfterRename = false;
  const { projectArchive, projectCompletedFolder, movedCompletedPath } = completionSafetyCases;
  await vault.createFolder(projectArchive);
  await vault.createFolder(projectCompletedFolder);
  await activeLeaf.app.fileManager.renameFile(vault.getFileByPath(task.notePath), movedCompletedPath);
  controls.markdown = moveCompletedRowToBlog(controls.markdown, task.notePath);
  await emitModify();
  const retry = await currentProps(mounts).onMoveToHistory(currentTask(mounts, movedCompletedPath));
  assert.equal(retry.moved, 0);
  assert.equal(retry.failures.length, 1);
  assert.equal(await vault.read(history), saved);
  assert.ok(currentTask(mounts, movedCompletedPath));
});

test("011 частичный перенос прежней заметки сообщает фактический путь в архиве", async (t) => {
  const { mounts, controls, activeLeaf, trashed } = await openTasksFixture(t, historyTransferCase.working);
  const { vault } = activeLeaf.app;
  controls.taskMarkdown = historyTransferCase.taskBody;
  controls.updateLinksAfterRename = false;
  controls.beforeProcess = async () => {
    controls.beforeProcess = undefined;
    await vault.create(renameTaskCase.oldPath, differentTaskNoteMarkdown);
    throw new Error(historyTransferCase.beforeFailure);
  };
  const { moved, failures } = await currentProps(mounts).onMoveToHistory(currentTask(mounts, renameTaskCase.oldPath));
  assert.equal(moved, 0);
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, completionSafetyCases.legacyMoveMessage);
  assert.doesNotMatch(failures[0].message, completionSafetyCases.systemTrashMessage);
  assert.ok(vault.getFileByPath(completionArchiveCase.completedPath));
  assert.equal(await vault.read(vault.getFileByPath(renameTaskCase.oldPath)), differentTaskNoteMarkdown);
  assert.deepEqual(trashed, []);
});

test("011 помещает обычную выполненную заметку под исходным именем", async (t) => {
  const { unchecked, originalPath } = completionArchiveRoundTrip[0];
  const { mounts, note, controls, activeLeaf } = await openTasksFixture(t, unchecked, { taskNotePath: originalPath });
  controls.taskMarkdown = completionArchiveCase.body;
  await completeFirstTask(mounts);
  assert.equal(note.path, completionArchiveCase.completedPath);
  const task = currentTask(mounts);
  assert.equal(task.title, completionArchiveCase.completedTitle);
  await currentProps(mounts).onSetCompleted(task, false);
  assert.equal(note.path, originalPath);
  assert.equal(await activeLeaf.app.vault.read(note), completionArchiveCase.body);
});

test("011 отказ системной корзины сохраняет исходную задачу, подтверждение удаляет только её", async (t) => {
  const [{ markdown, after }] = archiveTaskCases;
  const { controls, mounts, note, trashed, activeLeaf } = await openTasksFixture(t, markdown);
  const task = currentTask(mounts, note.path);
  controls.systemTrashAvailable = false;
  assert.equal((await currentProps(mounts).onArchiveTask({ task })).ok, false);
  assert.equal(controls.markdown, markdown);
  assert.equal(trashed.length, 0);
  controls.systemTrashAvailable = true;
  assert.equal((await currentProps(mounts).onArchiveTask({ task })).ok, true);
  assert.equal(controls.markdown, after);
  assert.deepEqual(trashed.map(({ path }) => path), [renameTaskCase.oldPath]);
  assert.equal(activeLeaf.app.vault.getFileByPath(historyFile), null);
});

test("011 длинное имя в корзине сохраняет расширение и целые эмодзи, отказ восстанавливает исходное имя", async (t) => {
  const [{ markdown, after }] = archiveTaskCases;
  for (const { stem, expected, base } of longTrashNameCases) {
    const path = renameTaskCase.oldPath.replace(renameTaskCase.oldTitle, stem);
    const source = markdown.replace(renameTaskCase.oldLink, path);
    const { activeLeaf, mounts, controls, trashed } = await openTasksFixture(t, source, { taskNotePath: path });
    controls.windowsTrashBasePath = base;
    const { vault } = activeLeaf.app;
    const task = () => currentTask(mounts, path);
    const calls = [];
    const nativeTrash = vault.adapter.trashSystem.bind(vault.adapter);
    vault.adapter.trashSystem = (staged) => {
      calls.push(staged);
      return nativeTrash(staged);
    };

    controls.taskMarkdown = completionArchiveCase.body;
    controls.systemTrashAvailable = false;
    assert.equal((await currentProps(mounts).onArchiveTask({ task: task() })).ok, false);
    assert.equal(await vault.read(vault.getFileByPath(path)), completionArchiveCase.body);
    assert.equal(controls.markdown, source);
    assert.equal(trashed.length, 0);
    assert.equal(await vault.adapter.exists(calls[0], false), false);

    controls.systemTrashAvailable = true;
    assert.equal((await currentProps(mounts).onArchiveTask({ task: task() })).ok, true);
    assert.equal(controls.markdown, after);
    assert.deepEqual(trashed.map((item) => item.path), [path]);
    assert.equal(calls.length, 2);
    assert.notEqual(calls[0], calls[1]);
    for (const staged of calls) {
      const readable = staged.replace(stagedPrefix, "");
      assert.equal(readable, expected);
      if (base) assert.ok(`${base}/${staged}`.length <= maxWindowsPath);
      else assert.ok(Buffer.byteLength(staged) <= maxNameBytes);
    }
  }
});

test("011 очередь корзины не удаляет подмену по прежнему пути задачи", async (t) => {
  const [{ markdown }] = archiveTaskCases;
  const { activeLeaf, mounts, note, trashed, controls } = await openTasksFixture(t, markdown);
  const { vault, fileManager } = activeLeaf.app;
  const task = currentTask(mounts, note.path);
  const originalTrash = vault.adapter.trashSystem.bind(vault.adapter);
  vault.adapter.trashSystem = async (path) => {
    if (path === task.notePath) {
      await fileManager.renameFile(note, renameTaskCase.newPath);
      await vault.create(path, differentTaskNoteMarkdown);
    } else {
      await vault.create(task.notePath, differentTaskNoteMarkdown);
    }
    return originalTrash(path);
  };
  await currentProps(mounts).onArchiveTask({ task });
  const replacement = vault.getFileByPath(task.notePath);
  assert.ok(replacement, "подмена сохранена по исходному пути");
  assert.equal(await vault.read(replacement), differentTaskNoteMarkdown);
  assert.equal(controls.markdown, markdown);
  assert.ok(trashed.every(({file}) => file === note));
});

test("011 после сбоя индекса корзины фактическое удаление ещё можно завершить", async (t) => {
  const [{ markdown, after }] = archiveTaskCases;
  const { activeLeaf, mounts, note, trashed, controls } = await openTasksFixture(t, markdown);
  const { vault } = activeLeaf.app;
  const task = currentTask(mounts, note.path);
  const originalTrash = vault.adapter.trashSystem.bind(vault.adapter);
  vault.adapter.trashSystem = async (path) => {
    await originalTrash(path);
    throw new Error(completionArchiveCase.writeFailure);
  };
  const result = await currentProps(mounts).onArchiveTask({ task });
  if (!result.ok) {
    assert.ok(result.pending);
    assert.equal((await currentProps(mounts).onArchiveTask({ task, pending: result.pending })).ok, true);
  }
  assert.equal(controls.markdown, after);
  assert.equal(trashed.length, 1);
});

test("011 системная корзина принимает заметку с UTF-8 BOM", async (t) => {
  const [{ markdown, after }] = archiveTaskCases;
  const { activeLeaf, mounts, note, trashed, controls } = await openTasksFixture(t, markdown);
  const { vault } = activeLeaf.app;
  const task = currentTask(mounts, note.path);
  const rawRead = vault.adapter.read.bind(vault.adapter);
  vault.adapter.read = async (path) => {
    if (path === task.notePath) return withBom(await vault.read(note));
    const text = await rawRead(path);
    return text.startsWith(taskNoteMarkdown) ? withBom(text) : text;
  };
  assert.equal((await currentProps(mounts).onArchiveTask({ task })).ok, true);
  assert.equal(controls.markdown, after);
  assert.deepEqual(trashed.map(({file}) => file), [note]);
});

test("011 подготовка корзины восстанавливает подмену, успевшую занять исходный путь", async (t) => {
  const [{ markdown }] = archiveTaskCases;
  const { activeLeaf, mounts, note, trashed, controls } = await openTasksFixture(t, markdown);
  controls.updateLinksAfterRename = false;
  const { vault, fileManager } = activeLeaf.app;
  const task = currentTask(mounts, note.path);
  const originalRename = vault.adapter.rename.bind(vault.adapter);
  vault.adapter.rename = async (path, destination) => {
    if (path === task.notePath) {
      await fileManager.renameFile(note, renameTaskCase.newPath);
      await vault.create(path, differentTaskNoteMarkdown);
    }
    return originalRename(path, destination);
  };
  assert.equal((await currentProps(mounts).onArchiveTask({ task })).ok, false);
  assert.equal(vault.getFileByPath(renameTaskCase.newPath), note);
  assert.equal(await vault.read(vault.getFileByPath(task.notePath)), differentTaskNoteMarkdown);
  assert.equal(controls.markdown, markdown);
  assert.deepEqual(trashed, []);
});

test("011 отказ корзины не позволяет откату перезаписать позднюю подмену", async (t) => {
  const [{ markdown }] = archiveTaskCases;
  const { activeLeaf, mounts, note, trashed, controls } = await openTasksFixture(t, markdown);
  const { vault } = activeLeaf.app;
  const task = currentTask(mounts, note.path);
  controls.systemTrashAvailable = false;
  const originalRename = vault.adapter.rename.bind(vault.adapter);
  const originalCopy = vault.adapter.copy.bind(vault.adapter);
  vault.adapter.rename = async (path, target) => {
    if (target === task.notePath) {
      const file = await vault.create(target, differentTaskNoteMarkdown);
      //TODO: Нативное переименование перезаписывает назначение при гонке после проверки.
      await vault.process(file, () => taskNoteMarkdown);
      return;
    }
    return originalRename(path, target);
  };
  vault.adapter.copy = async (path, target) => {
    await vault.create(target, differentTaskNoteMarkdown);
    return originalCopy(path, target);
  };
  const result = await currentProps(mounts).onArchiveTask({ task });
  assert.equal(result.ok, false);
  assert.equal(await vault.read(vault.getFileByPath(task.notePath)), differentTaskNoteMarkdown);
  const staged = result.message.match(stagedPath)?.[1];
  assert.ok(staged);
  assert.equal(await vault.adapter.read(staged), taskNoteMarkdown);
  assert.equal(controls.markdown, markdown);
  assert.deepEqual(trashed, []);
});

test("011 переименование выполненной задачи меняет название и сохраняет обратимость", async (t) => {
  const [, { unchecked }] = completionArchiveRoundTrip;
  const { activeLeaf, mounts, note, controls } = await openTasksFixture(t, unchecked);
  controls.updateLinksAfterRename = true;
  const task = () => currentTask(mounts);
  await completeFirstTask(mounts);
  const { newTitle } = renameTaskCase;
  assert.equal((await currentProps(mounts).onRenameTask({ task: task(), title: newTitle, sourceMarkdown: controls.markdown })).ok, true);
  assert.equal(note.path, completionArchiveCase.renamedCompletedPath);
  assert.equal(task().title, completionArchiveCase.renamedCompletedTitle);
  await currentProps(mounts).onSetCompleted(task(), false);
  assert.equal(note.path, renameTaskCase.newPath);
  assert.equal(task().title, newTitle);
  assert.equal(await activeLeaf.app.vault.read(note), taskNoteMarkdown);
});

test("011 завершённая задача переносится в архив другого проекта и возвращается в его очередь", async (t) => {
  const [{ markdown }] = transferTaskCases;
  const { activeLeaf, mounts, note } = await openTasksFixture(t, markdown);
  const { vault } = activeLeaf.app;
  const task = () => currentRows(mounts).find(({ id }) => id === currentTasksExpected.taskId);
  await vault.createFolder(completionSafetyCases.projectArchive);
  await currentProps(mounts).onSetCompleted(task(), true);
  const { projectPath, taskPath } = transferTaskCase;
  const result = await currentProps(mounts).onTransferTask({ task: task(), projectPath });
  assert.equal(result.ok, true);
  assert.equal(note.path, completionSafetyCases.movedCompletedPath);
  assert.equal(task().completed, true);
  await currentProps(mounts).onSetCompleted(task(), false);
  assert.equal(note.path, taskPath);
  assert.equal(await vault.read(note), taskNoteMarkdown);
});

test("011 свободное исходное имя с двойным расширением восстанавливается после выполнения", async (t) => {
  const [, { unchecked, originalPath }] = completionArchiveRoundTrip;
  const { doubleExtensionPath: path } = completionArchiveCase;
  const { mounts, note } = await openTasksFixture(t, unchecked.replace(originalPath, path), { taskNotePath: path });
  await completeFirstTask(mounts);
  const { onSetCompleted } = currentProps(mounts);
  assert.equal(note.path, completionArchiveCase.doubleExtensionCompletedPath);
  await onSetCompleted(currentTask(mounts), false);
  assert.equal(note.path, path);
});

test("011 история и статистика сохраняют две одноимённые задачи после очистки", async (t) => {
  const { originalPath, unchecked } = completionArchiveRoundTrip[0];
  const { mounts, controls, activeLeaf, emitModify, trashed } = await openTasksFixture(t, unchecked, { taskNotePath: originalPath });
  const { app: { vault } } = activeLeaf;
  controls.taskMarkdown = completionArchiveCase.body;
  await completeFirstTask(mounts);
  const first = currentTask(mounts);
  assert.equal((await currentProps(mounts).onMoveToHistory(first)).moved, 1);
  await vault.create(originalPath, differentTaskNoteMarkdown);
  controls.markdown = unchecked;
  await emitModify();
  await completeFirstTask(mounts);
  const second = currentTask(mounts);
  assert.equal((await currentProps(mounts).onMoveToHistory()).moved, 1);
  const historical = () => historyRows(mounts);
  assert.deepEqual(Array.from(historical(), ({ title }) => title), [first.title, second.title]);
  const history = vault.getFileByPath(historyFile);
  const saved = await vault.read(history);
  const period = { start: first.completedAt, end: first.completedAt };
  await currentProps(mounts).onChangePeriod(period);
  await currentProps(mounts).onOpenStatistics();
  const renderedCharts = () => charts(mounts.at(-1).markup);
  const before = renderedCharts();
  assert.ok(before?.includes(fullBar));
  await activeLeaf.goBack();
  const unrelated = await vault.create(unrelatedPath, taskNoteMarkdown);
  controls.systemTrashAvailable = false;
  assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 0);
  assert.ok(vault.getFileByPath(first.notePath));
  assert.equal(await vault.read(history), saved);
  controls.systemTrashAvailable = true;
  assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 2);
  assert.deepEqual(trashed.map(({ path }) => path), [first.notePath, second.notePath]);
  assert.equal(await vault.read(history), saved);
  assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 0);
  assert.equal(vault.getFileByPath(unrelated.path), unrelated);
  assert.ok(historical().every(({notePath, completedAt}) => !notePath && completedAt === first.completedAt));
  assert.deepEqual(Array.from(historical(), ({ id }) => id), [first.id, second.id]);
  const replacement = await vault.create(first.notePath, differentTaskNoteMarkdown);
  await emitModify(history);
  assert.equal(historical()[0].notePath, undefined);
  assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 0);
  assert.equal(vault.getFileByPath(first.notePath), replacement);
  await currentProps(mounts).onOpenHistory();
  await currentProps(mounts).onChangeHistoryPeriod(period);
  const historyView = historyScreen(mounts.at(-1).markup);
  assert.equal(historyView.match(taskRows)?.length, 2);
  assert.doesNotMatch(historyView, draftLink);
  await activeLeaf.goBack();
  await currentProps(mounts).onOpenStatistics();
  assert.match(mounts.at(-1).markup, twoCompleted);
  assert.equal(renderedCharts(), before);
});

test("011 очистка пропускает скрытую выполненную задачу и останавливается при правке истории", async (t) => {
  const { originalPath, unchecked } = completionArchiveRoundTrip[0];
  const { mounts, controls, activeLeaf, emitModify, trashed } = await openTasksFixture(t, unchecked, { taskNotePath: originalPath });
  const { app: { vault } } = activeLeaf;
  controls.taskMarkdown = completionArchiveCase.body;
  await completeFirstTask(mounts);
  const task = currentTask(mounts);
  const current = controls.markdown;
  const history = await vault.create(historyFile, recordedTask(task));
  await currentProps(mounts).preferences.setCompletedVisible(false);
  await emitModify(history);
  assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 0);
  assert.equal(controls.markdown, current);
  assert.deepEqual(trashed, []);

  assert.equal((await currentProps(mounts).onMoveToHistory()).moved, 1);
  let sourceReads = 0;
  controls.beforeReadSource = async () => {
    if (++sourceReads === 1) await vault.process(history, (markdown) => `${markdown}${externalListEdit}`);
  };
  const result = await currentProps(mounts).onCleanCompleted();
  assert.equal(result.moved, 0);
  assert.equal(result.failures.length, 1);
  assert.ok(vault.getFileByPath(task.notePath));
  assert.deepEqual(trashed, []);
});

test("011 очистка отправляет проверенный файл в корзину и сохраняет позднюю подмену", async (t) => {
  const { unchecked, originalPath } = completionArchiveRoundTrip[0];
  const { activeLeaf, mounts, controls, note, trashed } = await openTasksFixture(t, unchecked, { taskNotePath: originalPath });
  const { vault } = activeLeaf.app;
  controls.taskMarkdown = completionArchiveCase.body;
  await completeFirstTask(mounts);
  const task = currentTask(mounts);
  assert.equal((await currentProps(mounts).onMoveToHistory(task)).moved, 1);
  const history = vault.getFileByPath(historyFile);
  const saved = await vault.read(history);
  const originalTrash = vault.adapter.trashSystem.bind(vault.adapter);
  vault.adapter.trashSystem = async (path) => {
    if (path === task.notePath) {
      await activeLeaf.app.fileManager.renameFile(note, renameTaskCase.newPath);
    }
    await vault.create(task.notePath, differentTaskNoteMarkdown);
    return originalTrash(path);
  };
  assert.equal((await currentProps(mounts).onCleanCompleted()).moved, 1);
  assert.deepEqual(trashed.map(({file}) => file), [note]);
  assert.equal(await vault.read(vault.getFileByPath(task.notePath)), differentTaskNoteMarkdown);
  assert.equal(await vault.read(history), saved);
});

test("011 очистка сохраняет файл при исчезновении истории на последнем чтении", async (t) => {
  for (const isIndexDelayed of [false, true]) {
    const { unchecked, originalPath } = completionArchiveRoundTrip[0];
    const { activeLeaf, mounts, controls, trashed } = await openTasksFixture(t, unchecked, { taskNotePath: originalPath });
    const { vault } = activeLeaf.app;
    controls.taskMarkdown = completionArchiveCase.body;
    await completeFirstTask(mounts);
    const task = currentTask(mounts);
    assert.equal((await currentProps(mounts).onMoveToHistory(task)).moved, 1);
    const history = vault.getFileByPath(historyFile);
    const rawRead = vault.adapter.read.bind(vault.adapter);
    const { taskBody } = completionArchiveCase;
    let taskReads = 0;
    vault.adapter.read = async (path) => {
      const markdown = await rawRead(path);
      if (markdown.includes(taskBody) && ++taskReads === 2) {
        const indexedStat = { ...history.stat };
        await vault.process(history, () => "");
        if (isIndexDelayed) Object.assign(history.stat, indexedStat);
      }
      return markdown;
    };
    const { moved, failures } = await currentProps(mounts).onCleanCompleted();
    assert.equal(moved, 0, `задержка индекса: ${isIndexDelayed}`);
    assert.equal(failures.length, 1);
    assert.equal(await vault.read(history), "");
    assert.ok(vault.getFileByPath(task.notePath));
    assert.deepEqual(trashed, []);
  }
});

test("удаление отправляет в корзину только выбранную задачу из обоих списков", async (t) => {
  const { oldPath, body } = renameTaskCase;
  for (const { markdown, after, today, completed } of archiveTaskCases) {
    const { activeLeaf, controls, mounts, renames, trashed, writes } = await openTasksFixture(t, markdown);
    controls.taskMarkdown = body;
    controls.updateLinksAfterRename = today;
    const { onArchiveTask, state: { document: { groups } } } = mounts.at(-1).element.props;
    const task = groups.flatMap(({ tasks }) => tasks).find(({ notePath }) => notePath === oldPath);
    assert.equal(task.completed, completed);
    assert.equal((await onArchiveTask({ task })).ok, true);
    assert.equal(activeLeaf.app.vault.getFileByPath(oldPath), null);
    assert.deepEqual(trashed.map(({path, markdown}) => ({path, markdown})), [{path: oldPath, markdown: body}]);
    assert.deepEqual(renames, []);
    assert.deepEqual(writes, [after]);
    assert.equal(controls.markdown, after);
  }
});

test("удаление повторяет только запись списка и сохраняет файл, созданный по прежнему пути", async (t) => {
  const { oldPath } = renameTaskCase;
  const [{ markdown, after }] = archiveTaskCases;
  const { activeLeaf, controls, mounts, createdNotes, emitModify, trashed } = await openTasksFixture(t, markdown);
  const { app: { vault } } = activeLeaf;
  const current = () => mounts.at(-1).element.props;
  const task = current().state.document.groups.flatMap(({ tasks }) => tasks).find(({ notePath }) => notePath === oldPath);
  const archive = (pending) => current().onArchiveTask({ task, pending });
  controls.beforeProcess = () => appendExternalListEdit(controls);
  const interrupted = await archive();
  assert.match(interrupted.message, systemTrashCase.alreadyTrashed);
  assert.ok(interrupted.message.includes(oldPath));
  assert.equal(vault.getFileByPath(oldPath), null);
  assert.equal(controls.markdown, `${markdown}${externalListEdit}`);
  controls.beforeProcess = undefined;
  const replacement = await vault.create(oldPath, differentTaskNoteMarkdown);
  await emitModify();
  assert.equal((await archive(interrupted.pending)).ok, false);
  assert.equal(vault.getFileByPath(oldPath), replacement);
  createdNotes.delete(oldPath);
  await emitModify();
  assert.equal((await archive(interrupted.pending)).ok, true);
  assert.equal((await archive(interrupted.pending)).ok, true);
  assert.equal(controls.markdown, `${after}${externalListEdit}`);
  assert.deepEqual(trashed.map(({path}) => path), [oldPath]);
});

test("архивирование отказывает до переноса при неоднозначной строке в блоке «В работе»", async (t) => {
  const { oldPath } = renameTaskCase;
  const { controls, mounts, note, renames, writes } = await openTasksFixture(t, transferWithAmbiguousToday);
  const { onArchiveTask, state: { document: { groups } } } = mounts.at(-1).element.props;
  const task = groups.flatMap(({ tasks }) => tasks).find(({ notePath }) => notePath === oldPath);
  assert.equal((await onArchiveTask({ task })).ok, false);
  assert.equal(note.path, oldPath);
  assert.equal(controls.markdown, transferWithAmbiguousToday);
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, []);
});

test("перенос в другой проект меняет папку и оставляет задачу в нужном списке", async (t) => {
  const { projectPath, taskPath } = transferTaskCase;
  const { oldPath, body } = renameTaskCase;
  for (const { markdown, today, completed, updateLinks } of transferTaskCases) {
    const { controls, mounts, note, renames } = await openTasksFixture(t, markdown);
    controls.taskMarkdown = body;
    controls.updateLinksAfterRename = updateLinks;
    const { onTransferTask, state: { document: { groups } } } = mounts.at(-1).element.props;
    const task = groups.flatMap(({ tasks }) => tasks).find(({ notePath }) => notePath === oldPath);
    const result = await onTransferTask({ task, projectPath });
    assert.equal(result.ok, true);
    assert.deepEqual(renames, [taskPath]);
    assert.equal(note.path, taskPath);
    assert.equal(controls.taskMarkdown, body);
    assert.ok(controls.markdown.includes(`[[${taskPath}]]`));
    const { state: { document: { groups: updatedGroups } } } = mounts.at(-1).element.props;
    const owners = updatedGroups.filter(({ tasks }) => tasks.some(({ notePath }) => notePath === taskPath));
    assert.equal(owners.length, 1);
    const [owner] = owners;
    const updated = owner.tasks.find(({ notePath }) => notePath === taskPath);
    assert.equal(updated.id, task.id);
    assert.equal(updated.completed, completed);
    if (today) {
      assert.equal(owner.kind, "today");
      assert.equal(updated.line, task.line);
      assert.equal(updated.projectPath, projectPath);
    } else {
      assert.equal(owner.notePath, projectPath);
      assert.equal(owner.tasks.at(-1), updated);
    }
  }
});

test("перенос защищает занятый путь и повторяет запись списка с тем же файлом", async (t) => {
  const { projectPath, taskPath, outsidePeriod, occupied, partial } = transferTaskCase;
  const { oldPath } = renameTaskCase;
  const [{ markdown }] = transferTaskCases;
  const { controls, mounts, note, renames } = await openTasksFixture(t, markdown);
  const props = () => mounts.at(-1).element.props;
  const task = props().state.document.groups.flatMap(({ tasks }) => tasks).find(({ notePath }) => notePath === oldPath);
  const transfer = (pending) => props().onTransferTask({ task, projectPath, pending });
  assert.equal((await props().onTransferTask({ task, projectPath: outsidePeriod })).ok, false);
  assert.deepEqual(renames, []);
  controls.unindexedPaths = [taskPath];
  assert.match((await transfer()).message, occupied);
  assert.equal(note.path, oldPath);
  controls.unindexedPaths = [];
  controls.updateLinksAfterRename = false;
  controls.beforeProcess = () => appendExternalListEdit(controls);
  const missed = await transfer();
  assert.match(missed.message, partial);
  assert.equal(note.path, taskPath);
  controls.beforeProcess = undefined;
  assert.equal((await transfer(missed.pending)).ok, true);
  assert.equal((await transfer(missed.pending)).ok, true);
  assert.ok(controls.markdown.endsWith(externalListEdit));
  assert.deepEqual(renames, [taskPath]);
});

test("перенос не переписывает короткую ссылку, сменившую цель перед записью", async (t) => {
  const { projectPath, taskPath, partial } = transferTaskCase;
  const { controls, emitModify, mounts, note, replacementNote, renames, writes } = await openTasksFixture(t, transferWithShortLink);
  const current = () => mounts.at(-1).element.props;
  const { state: { document: { groups } } } = current();
  const [task] = groups.flatMap(({ tasks }) => tasks);
  const transfer = (pending) => current().onTransferTask({ task, projectPath, pending });
  controls.updateLinksAfterRename = false;
  controls.beforeProcess = () => { controls.shortLinkDestination = replacementNote; };

  const result = await transfer();
  assert.equal(result.ok, false);
  assert.match(result.message, partial);
  assert.equal(note.path, taskPath);
  assert.equal(controls.markdown, transferWithShortLink);
  assert.deepEqual(writes, []);

  controls.beforeProcess = undefined;
  controls.shortLinkDestination = null;
  await emitModify();
  assert.equal((await transfer(result.pending)).ok, true);
  assert.equal(writes.length, 1);
  assert.deepEqual(renames, [taskPath]);
});

test("перенос из блока «В работе» отклоняет неоднозначную строку до записи", async (t) => {
  const { projectPath } = transferTaskCase;
  const { oldPath } = renameTaskCase;
  const { controls, mounts, note, renames, writes } = await openTasksFixture(t, transferWithAmbiguousToday);
  const { onTransferTask, state: { document: { groups } } } = mounts.at(-1).element.props;
  const [task] = groups.flatMap(({ tasks }) => tasks);

  const result = await onTransferTask({ task, projectPath });
  assert.equal(result.ok, false);
  assert.match(result.message, completionFeedback.ambiguous);
  assert.equal(note.path, oldPath);
  assert.equal(controls.markdown, transferWithAmbiguousToday);
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, []);
});

async function removeFixture(directory, parent = tmpdir()) {
  const resolved = await realpath(directory);
  assert.equal(dirname(resolved), await realpath(parent));
  await rm(resolved, { recursive: true, force: true });
}

async function waitForBuild(child, ready) {
  const deadline = Date.now() + 10000;
  while (child.exitCode === null && child.signalCode === null && Date.now() < deadline) {
    if (await ready()) return true;
    await setTimeout(50);
  }
  return false;
}

test("кнопка открывает, повторно активирует и позволяет переоткрыть вкладку", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, views, leaves, mounts, notices, ribbonClick } = fixture;
  assert.equal(views.size, 1, "плагин регистрирует тип вкладки");
  assert.equal(typeof ribbonClick, "function", "плагин регистрирует кнопку");

  await Promise.all([ribbonClick(), ribbonClick()]);
  assert.equal(leaves.length, 1, "быстрые повторные нажатия открывают одну вкладку");
  assert.equal(fixture.activeLeaf, leaves[0]);
  assert.equal(fixture.activeLeaf.view.getDisplayText(), viewTitle);
  assert.match(mounts[0].markup, viewHeading);
  assert.match(mounts[0].markup, legacyTask);
  assert.match(mounts[0].markup, legacyProject);

  await ribbonClick();
  assert.equal(leaves.length, 1, "открытая вкладка используется повторно");

  await fixture.activeLeaf.view.onClose();
  leaves.pop();
  assert.equal(mounts[0].closed, true);
  await ribbonClick();
  assert.equal(mounts.length, 2);

  await fixture.activeLeaf.view.onClose();
  leaves.pop();
  controls.failNextOpen = true;
  await ribbonClick();
  assert.equal(notices.length, 1);
  assert.equal(leaves.length, 0, "после ошибки не остаётся пустая вкладка");
  await ribbonClick();
  assert.equal(mounts.length, 3, "после ошибки можно открыть вкладку повторно");
});

test("макет показывает период, пустой блок «В работе» и доступные действия просмотра", async () => {
  const fixture = await createCurrentTasksFixture();
  const { mounts, ribbonClick } = fixture;
  const { period, emptyToday, todayPanel, projectPanel, disclosure, history } = tasksDesign;
  await ribbonClick();
  const { markup } = mounts.at(-1);
  assert.match(markup, period);
  assert.match(markup, emptyToday);
  assert.ok(markup.includes(todayPanel) && markup.includes(projectPanel));
  assert.ok(markup.indexOf(todayPanel) < markup.indexOf(projectPanel));
  assert.match(markup, disclosure);
  assert.match(markup, history);
  await fixture.activeLeaf.view.onClose();
});

test("список читает прежнюю заметку и переключается на новое имя при её появлении", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, ribbonClick, emitModify, renamedSource } = fixture;
  await ribbonClick();
  assert.equal(mounts.at(-1).element.props.state.document.sourcePath, sourceNotePaths.legacy);

  controls.renamedSourceAvailable = true;
  await emitModify(renamedSource);
  assert.equal(mounts.at(-1).element.props.state.document.sourcePath, sourceNotePaths.renamed);
  assert.match(mounts.at(-1).markup, legacyTask);
  await fixture.activeLeaf.view.onClose();
});

test("архивация галочкой сохраняет дату и возвращает файл в исходную папку", async (t) => {
  for (const { originalPath, originalFolder, unchecked, checked, restored } of completionArchiveRoundTrip) {
    const fixture = await createCurrentTasksFixture({ taskNotePath: originalPath });
    const { controls, leaves, mounts, note, renames, ribbonClick, writes } = fixture;
    controls.markdown = unchecked;
    controls.taskMarkdown = completionArchiveCase.body;
    await ribbonClick();
    t.after(() => fixture.activeLeaf.view.onClose());
    await completeFirstTask(mounts);

    assert.equal(note.path, completionArchiveCase.completedPath);
    assert.equal(controls.markdown, checked);
    assert.ok(controls.taskMarkdown.includes(`completed_at: ${new Date().toLocaleDateString("sv-SE")}`));
    assert.ok(controls.taskMarkdown.includes(`completion_origin: ${originalFolder}\n`));
    assert.match(mounts.at(-1).markup, completionFeedback.checked);

    await fixture.activeLeaf.view.onClose();
    leaves.pop();
    await ribbonClick();
    const { state: { document }, onSetCompleted } = mounts.at(-1).element.props;
    const [task] = document.groups.flatMap(({ tasks }) => tasks);
    assert.equal(task.id, currentTasksExpected.taskId);
    assert.equal(task.completedAt, new Date().toLocaleDateString("sv-SE"));
    await onSetCompleted(task, false);

    assert.equal(note.path, originalPath);
    assert.equal(controls.taskMarkdown, completionArchiveCase.body);
    assert.deepEqual(writes, [checked, restored]);
    assert.deepEqual(renames, [completionArchiveCase.completedPath, originalPath]);
  }
});

test("кнопка статистики доступна в текущем списке", async (t) => {
  const { mounts, writes } = await openTasksFixture(t, propertyTasks);
  assert.match(mounts.at(-1).markup, statisticsButton);
  assert.deepEqual(writes, []);
});

test("дата показывается под названием выполненной задачи в обоих блоках", async (t) => {
  const fixture = await createCurrentTasksFixture({ taskNotePath: archiveTaskCase.taskPath });
  const { controls, mounts, note, ribbonClick, emitModify, writes } = fixture;
  const { archivedActive, noteWithDate, noteWithInvalidDate, noteWithZeroYear, expectedDate, caption, dateElement } = completionDateDisplay;
  const markup = () => mounts.at(-1).markup;
  controls.markdown = legacyArchivedToday;
  await ribbonClick();
  t.after(() => fixture.activeLeaf.view.onClose());
  assert.doesNotMatch(markup(), dateElement, "старая галочка без даты");

  controls.taskMarkdown = noteWithDate;
  for (const checked of [legacyArchivedToday, standardCompletionArchive[1].checked.replace(
    completionArchiveCase.completedPath, archiveTaskCase.taskPath,
  )]) {
    controls.markdown = checked;
    await emitModify(note);
    assert.match(markup(), caption);
  }

  controls.taskMarkdown = noteWithInvalidDate;
  await emitModify(note);
  assert.doesNotMatch(markup(), dateElement, "несуществующая календарная дата");

  controls.taskMarkdown = noteWithZeroYear;
  await emitModify(note);
  assert.doesNotMatch(markup(), dateElement, "нулевой год недопустим в HTML-дате");

  controls.taskMarkdown = noteWithDate;
  controls.markdown = archivedActive;
  await emitModify();
  assert.equal(mounts.at(-1).element.props.state.document.groups[0].tasks[0].completedAt, expectedDate);
  assert.doesNotMatch(markup(), dateElement, "активная задача с оставшейся датой");
  assert.deepEqual(writes, []);
});

test("дата новой архивной ссылки перечитывается при быстрой внешней правке", async (t) => {
  const fixture = await createCurrentTasksFixture({ taskNotePath: archiveTaskCase.taskPath });
  const { controls, mounts, note, ribbonClick, emitModify } = fixture;
  const { empty, withTask, first, second, expected } = lateCompletionDateUpdate;
  controls.markdown = empty;
  controls.taskMarkdown = first;
  await ribbonClick();
  t.after(() => fixture.activeLeaf.view.onClose());
  const reading = Promise.withResolvers();
  const proceed = Promise.withResolvers();
  controls.afterTaskSnapshot = (file) => {
    if (file !== note) return;
    controls.afterTaskSnapshot = undefined;
    reading.resolve();
    return proceed.promise;
  };
  controls.markdown = withTask;
  const earlier = emitModify();
  await reading.promise;
  controls.taskMarkdown = second;
  await emitModify(note);
  proceed.resolve();
  await earlier;
  await new Promise(setImmediate);
  const { groups } = mounts.at(-1).element.props.state.document;
  assert.equal(groups[0].tasks[0].completedAt, expected);
});

test("галочка из блока «В работе» переносит отмеченную строку первой среди выполненных своего проекта", async (t) => {
  const { controls, mounts, note, renames, writes } = await openTasksFixture(t, completeTodayCase.before);
  await completeFirstTask(mounts);
  assert.equal(controls.markdown, completeTodayCase.checked);
  const { onSetCompleted, state: { document: { groups: [today, owner] } } } = mounts.at(-1).element.props;
  assert.equal(today.tasks.length, 1);
  assert.equal(today.tasks[0].completed, false);
  const [task] = owner.tasks;
  assert.equal(task.completed, true);
  assert.equal(task.completedAt, new Date().toLocaleDateString("sv-SE"));
  assert.equal(note.path, completionArchiveCase.completedPath);
  await onSetCompleted(task, false);
  assert.equal(note.path, renameTaskCase.oldPath);
  assert.equal(controls.taskMarkdown, taskNoteMarkdown);
  assert.deepEqual(writes, [completeTodayCase.checked, completeTodayCase.restored]);
  assert.deepEqual(renames, [completionArchiveCase.completedPath, renameTaskCase.oldPath]);
});

test("галочка из блока «В работе» останавливается без однозначной карточки проекта", async (t) => {
  for (const markdown of [completeTodayCase.noOwner, completeTodayCase.duplicateOwner]) {
    const { controls, mounts, notices, note, renames, writes } = await openTasksFixture(t, markdown);
    await completeFirstTask(mounts);
    assert.equal(note.path, renameTaskCase.oldPath);
    assert.equal(controls.taskMarkdown, taskNoteMarkdown);
    assert.equal(controls.markdown, markdown);
    assert.match(notices.at(-1), completeTodayCase.noOwnerMessage);
    assert.deepEqual(renames, []);
    assert.deepEqual(writes, []);
  }
});

test("галочка перечитывает оба списка после записи и открытия", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, leaves, mounts, ribbonClick, emitModify, writes } = fixture;
  const props = () => mounts.at(-1).element.props;
  const reopen = async () => {
    await fixture.activeLeaf.view.onClose();
    leaves.pop();
    await ribbonClick();
  };

  await ribbonClick();
  assert.equal(props().onSetCompleted, undefined, "старый формат остаётся в режиме просмотра");
  for (const { unchecked, checked, restored } of standardCompletionArchive) {
    controls.markdown = unchecked;
    await emitModify();
    const { state: { document }, onSetCompleted } = props();
    assert.equal(typeof onSetCompleted, "function", "галочка получает команду для согласованного формата");
    const [task] = document.groups.flatMap((group) => group.tasks);
    await onSetCompleted(task, true);
    assert.equal(controls.markdown, checked);
    assert.match(mounts.at(-1).markup, completionFeedback.checked);
    await onSetCompleted(task, true);
    await reopen();
    assert.match(mounts.at(-1).markup, completionFeedback.checked);
    const { state: { document: updated }, onSetCompleted: apply } = props();
    const [updatedTask] = updated.groups.flatMap((group) => group.tasks);
    await apply(updatedTask, false);
    assert.equal(controls.markdown, restored);
    await reopen();
    assert.doesNotMatch(mounts.at(-1).markup, completionFeedback.checked);
  }
  assert.deepEqual(writes, standardCompletionArchive.flatMap(({ checked, restored }) => [checked, restored]));
  await fixture.activeLeaf.view.onClose();
});

test("архивация галочкой проверяет наличие папки, коллизию и запись даты до перемещения", async (t) => {
  const [before] = standardCompletionArchive;
  const { controls, mounts, notices, renames, note, writes } = await openTasksFixture(t, before.unchecked);
  controls.archiveAvailable = false;
  await completeFirstTask(mounts);
  assert.match(notices.at(-1), completionArchiveCase.missingArchive);
  controls.archiveAvailable = true;
  controls.unindexedPaths = [completionArchiveCase.completedPath, completionArchiveCase.occupiedCompletedPath];
  await completeFirstTask(mounts);
  assert.match(notices.at(-1), completionArchiveCase.occupied);
  assert.equal(controls.taskMarkdown, taskNoteMarkdown);
  controls.unindexedPaths = [];
  controls.frontmatterFailure = true;
  await completeFirstTask(mounts);
  assert.equal(note.path, renameTaskCase.oldPath);
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, []);
});

test("повтор архивации завершает отметку после внешнего изменения файла в архиве", async (t) => {
  const [before] = standardCompletionArchive;
  const { controls, mounts, notices, renames, note, writes } = await openTasksFixture(t, before.unchecked);
  controls.beforeProcess = () => {
    controls.taskMarkdown += externalListEdit;
    note.stat.mtime++;
  };
  await completeFirstTask(mounts);
  assert.match(notices.at(-1), completionArchiveCase.partial);
  assert.equal(note.path, completionArchiveCase.completedPath);
  assert.deepEqual(writes, []);

  controls.beforeProcess = undefined;
  await completeFirstTask(mounts);
  assert.deepEqual(renames, [completionArchiveCase.completedPath]);
  assert.deepEqual(writes, [before.checked]);
  assert.ok(controls.taskMarkdown.endsWith(externalListEdit));
});

test("галочка проверяет короткую ссылку после записи свойств", async (t) => {
  const { controls, mounts, replacementNote, notices, renames, writes } = await openTasksFixture(t, completionWithShortLink);
  controls.afterFrontmatter = () => { controls.shortLinkDestination = replacementNote; };
  await completeFirstTask(mounts);
  assert.match(notices.at(-1), completionFeedback.taskChanged);
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, []);
  assert.equal(controls.taskMarkdown, taskNoteMarkdown);
});

test("галочка сохраняет внешнюю правку свойств до перемещения", async (t) => {
  const [{ unchecked }] = standardCompletionArchive;
  const { controls, mounts, note, notices, renames, writes } = await openTasksFixture(t, unchecked);
  controls.afterFrontmatter = () => {
    controls.taskMarkdown = completionOriginUpdate.updated;
    note.stat.mtime++;
  };
  await completeFirstTask(mounts);
  assert.equal(controls.taskMarkdown, completionOriginUpdate.updated);
  assert.ok(notices.at(-1)?.includes(renameTaskCase.oldPath));
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, []);
});

test("откат галочки восстанавливает свойства при отказе после их записи", async (t) => {
  const [{ unchecked }] = standardCompletionArchive;
  const { controls, mounts, renames, writes } = await openTasksFixture(t, unchecked);
  controls.afterFrontmatter = () => {
    controls.afterFrontmatter = undefined;
    throw new Error(completionArchiveCase.writeFailure);
  };
  await completeFirstTask(mounts);
  assert.equal(controls.taskMarkdown, taskNoteMarkdown);
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, []);
});

test("снятие отметки сохраняет архив при коллизии и сообщает о частичной очистке свойств", async (t) => {
  const [before] = standardCompletionArchive;
  const { controls, mounts, notices, renames, note, writes } = await openTasksFixture(t, before.unchecked);
  await completeFirstTask(mounts);
  const reopen = async () => {
    const { state: { document }, onSetCompleted } = mounts.at(-1).element.props;
    await onSetCompleted(document.groups.find(({ tasks }) => tasks.length).tasks[0], false);
  };
  controls.unindexedPaths = [renameTaskCase.oldPath];
  await reopen();
  assert.match(notices.at(-1), completionArchiveCase.occupied);
  assert.equal(note.path, completionArchiveCase.completedPath);
  assert.deepEqual(writes, [before.checked]);

  controls.unindexedPaths = [];
  controls.frontmatterFailure = true;
  await reopen();
  assert.match(notices.at(-1), completionArchiveCase.cleanupFailed);
  assert.equal(note.path, renameTaskCase.oldPath);
  assert.deepEqual(writes, [before.checked, before.restored]);
  assert.deepEqual(renames, [completionArchiveCase.completedPath, renameTaskCase.oldPath]);
});

test("прежнюю галочку можно снять по текущему пути, архив требует известную исходную папку", async (t) => {
  const [old] = completionCases;
  for (const [markdown, path, isArchived] of [
    [old.checked, renameTaskCase.oldPath, false],
    [legacyArchivedToday, archiveTaskCase.taskPath, true],
  ]) {
    const fixture = await createCurrentTasksFixture({ taskNotePath: path });
    const { controls, mounts, notices, note, renames, ribbonClick, writes } = fixture;
    controls.markdown = markdown;
    await ribbonClick();
    t.after(() => fixture.activeLeaf.view.onClose());
    const { state: { document }, onSetCompleted } = mounts.at(-1).element.props;
    await onSetCompleted(document.groups.find(({ tasks }) => tasks.length).tasks[0], false);
    assert.equal(note.path, path);
    assert.deepEqual(renames, []);
    assert.deepEqual(writes, isArchived ? [] : [old.unchecked]);
    if (isArchived) assert.match(notices.at(-1), completionArchiveCase.archivedWithoutOrigin);
  }
});

test("снятие галочки проверяет исходную папку, изменённую после чтения свойств", async (t) => {
  const [{ checked }] = standardCompletionArchive;
  const fixture = await createCurrentTasksFixture({ taskNotePath: archiveTaskCase.taskPath });
  const { controls, mounts, notices, note, renames, ribbonClick, writes } = fixture;
  controls.markdown = checked.replace(completionArchiveCase.completedPath, archiveTaskCase.taskPath);
  controls.taskMarkdown = completionOriginUpdate.original;
  await ribbonClick();
  t.after(() => fixture.activeLeaf.view.onClose());
  let readsBeforeEdit = 2;
  controls.afterReadTask = () => {
    if (--readsBeforeEdit !== 0) return;
    controls.taskMarkdown = completionOriginUpdate.updated;
    note.stat.mtime++;
  };
  const { state: { document }, onSetCompleted } = mounts.at(-1).element.props;
  const [task] = document.groups.flatMap(({ tasks }) => tasks);
  await onSetCompleted(task, false);
  assert.match(notices.at(-1), completionFeedback.taskChanged);
  assert.equal(controls.taskMarkdown, completionOriginUpdate.updated);
  assert.equal(note.path, archiveTaskCase.taskPath);
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, []);
});

test("снятие прежней галочки работает у заметки в корне хранилища", async (t) => {
  const fixture = await createCurrentTasksFixture({ taskNotePath: completionArchiveCase.rootPath });
  const { controls, mounts, renames, ribbonClick, writes } = fixture;
  controls.markdown = legacyRootCompletion.before;
  await ribbonClick();
  t.after(() => fixture.activeLeaf.view.onClose());
  const { state: { document }, onSetCompleted } = mounts.at(-1).element.props;
  const [task] = document.groups.flatMap(({ tasks }) => tasks);
  await onSetCompleted(task, false);
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, [legacyRootCompletion.after]);
});

test("удаление отмеченной задачи перемещает её файл в корзину и убирает строку", async (t) => {
  const [before] = standardCompletionArchive;
  const { controls, mounts, renames, trashed } = await openTasksFixture(t, before.unchecked);
  await completeFirstTask(mounts);
  const { state: { document }, onArchiveTask } = mounts.at(-1).element.props;
  const [task] = document.groups.flatMap(({ tasks }) => tasks);

  assert.equal((await onArchiveTask({ task })).ok, true);
  assert.deepEqual(renames, [completionArchiveCase.completedPath]);
  assert.deepEqual(trashed.map(({path}) => path), [completionArchiveCase.completedPath]);
  assert.ok(!controls.markdown.includes(completionArchiveCase.completedPath));
});

async function completeFirstTask(mounts) {
  const { onSetCompleted, state: { document } } = mounts.at(-1).element.props;
  const [task] = document.groups.flatMap((group) => group.tasks);
  await onSetCompleted(task, true);
}

async function openHistoryFixture(t, { isArchived = true, markdown, taskMarkdown, historyMarkdown, settings, ...fixtureOptions } = {}) {
  const fixture = await createCurrentTasksFixture({
    taskNotePath: isArchived ? archiveTaskCase.taskPath : renameTaskCase.oldPath, settings, ...fixtureOptions,
  });
  const { controls, ribbonClick } = fixture;
  controls.markdown = markdown ?? (isArchived ? historyTransferCase.before : historyTransferCase.working);
  controls.taskMarkdown = taskMarkdown ?? historyTransferCase.taskBody;
  await ribbonClick();
  const { activeLeaf } = fixture;
  t.after(() => activeLeaf.view?.onClose());
  const { app: { vault } } = activeLeaf;
  const history = await vault.create(historyFile, historyMarkdown ?? historyTransferCase.history);
  await fixture.emitModify(history);
  return { ...fixture, vault, history, props: () => fixture.mounts.at(-1).element.props };
}

test("012 перенос с переиспользованным архивным путём записывает день нового ID и завершается повтором", async (t) => {
  const { path, earlierHistory, body, row, bothHistories, earlierId, id, earlierDay, day } = reusedArchiveCase;
  const { after } = historyTransferCase;
  const before = `${after}${row}`;
  const { controls, props, history, vault } = await openHistoryFixture(t, {
    taskNotePath: path, taskMarkdown: body, markdown: before, historyMarkdown: earlierHistory,
  });
  controls.beforeProcess = () => { throw new Error(historyTransferCase.beforeFailure); };
  assert.equal((await props().onMoveToHistory()).moved, 0);
  assert.equal(controls.markdown, before);
  assert.equal(await vault.read(history), bothHistories);
  controls.beforeProcess = undefined;
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 1, JSON.stringify(result.failures));
  assert.equal(controls.markdown, after);
  assert.equal(await vault.read(history), bothHistories);
  const records = props().state.document.historyGroups.flatMap(({ tasks }) => tasks);
  assert.deepEqual(Array.from(records, ({ id, completedAt }) => [id, completedAt]), [[earlierId, earlierDay], [id, day]]);
});

test("012 очистка переиспользованного пути требует запись истории с текущим полным ID", async (t) => {
  const { path, earlierHistory, body, bothHistories, earlierId, id, earlierDay, day } = reusedArchiveCase;
  const { after, withPeriod, statistics } = historyTransferCase;
  const { props, note, history, vault, emitModify, trashed, mounts } = await openHistoryFixture(t, {
    taskNotePath: path, taskMarkdown: body, markdown: withPeriod(after, statistics.noPeriodProperties), historyMarkdown: earlierHistory,
  });
  assert.equal((await props().onCleanCompleted()).moved, 0);
  assert.equal(vault.getFileByPath(path), note);
  assert.deepEqual(trashed, []);
  await vault.process(history, () => bothHistories);
  await emitModify(history);
  await props().onOpenStatistics();
  const markup = () => mounts.at(-1).markup;
  assert.match(markup(), historyCleanupCase.twoCompleted);
  const charts = historyCleanupCase.charts(markup());
  assert.ok(charts?.includes(historyCleanupCase.fullBar));
  const result = await props().onCleanCompleted();
  assert.equal(result.moved, 1, JSON.stringify(result.failures));
  assert.deepEqual(trashed.map((entry) => [entry.path, entry.markdown]), [[path, body]]);
  assert.equal(await vault.read(history), bothHistories);
  const records = props().state.document.historyGroups.flatMap(({ tasks }) => tasks);
  assert.deepEqual(Array.from(records, ({ id, completedAt, notePath }) => [id, completedAt, notePath]),
    [[earlierId, earlierDay, undefined], [id, day, undefined]]);
  assert.equal(historyCleanupCase.charts(markup()), charts);
});

test("012 журнал переносит прежнюю ссылку той же задачи и сохраняет запись другого ID по адресу назначения", async (t) => {
  const { activePath, activeRow, path, body, bothHistoriesBeforeArchive, bothHistories } = reusedArchiveCase;
  const { after } = historyTransferCase;
  const { controls, props, history, note, vault } = await openHistoryFixture(t, {
    taskNotePath: activePath, taskMarkdown: body, markdown: `${after}${activeRow}`, historyMarkdown: bothHistoriesBeforeArchive,
  });
  controls.updateLinksAfterRename = false;
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 1, JSON.stringify(result.failures));
  assert.equal(note.path, path);
  assert.equal(await vault.read(history), bothHistories);
});

test("012 перенос по обычному пути сохраняет прежнюю строку без маркера отдельно", async (t) => {
  const { activePath, activeRow, path, body, earlierLegacyHistory, withLegacyHistory, legacyActiveHistory, withLegacyActiveHistory } = reusedArchiveCase;
  const { after } = historyTransferCase;
  for (const [historyMarkdown, expected] of [[earlierLegacyHistory, withLegacyHistory], [legacyActiveHistory, withLegacyActiveHistory]]) {
    const { controls, props, history, note, vault } = await openHistoryFixture(t, {
      taskNotePath: activePath, taskMarkdown: body, markdown: `${after}${activeRow}`, historyMarkdown,
    });
    controls.updateLinksAfterRename = false;
    const result = await props().onMoveToHistory();
    assert.equal(result.moved, 1, JSON.stringify(result.failures));
    assert.equal(note.path, path);
    assert.equal(await vault.read(history), expected);
    assert.equal((await props().onCleanCompleted()).moved, 1);
    assert.equal(await vault.read(history), expected);
  }
});

test("012 очистка обычного архива защищает другую существующую заметку с тем же YAML ID", async (t) => {
  const { path, body, anotherReusablePath, withLegacyDuplicate } = reusedArchiveCase;
  const { props, note, vault, emitCreate, trashed } = await openHistoryFixture(t, {
    taskNotePath: path, taskMarkdown: body, markdown: historyTransferCase.after, historyMarkdown: withLegacyDuplicate,
  });
  const another = await vault.create(anotherReusablePath, body);
  await emitCreate(another);
  assert.equal((await props().onCleanCompleted()).moved, 0);
  assert.equal(vault.getFileByPath(path), note);
  assert.equal(vault.getFileByPath(anotherReusablePath), another);
  assert.deepEqual(trashed, []);
});

test("012 очистка оставляет доступную старую архивную заметку без ID", async (t) => {
  const { path, earlierLegacyHistory } = reusedArchiveCase;
  const { props, note, vault, trashed } = await openHistoryFixture(t, {
    taskNotePath: path, taskMarkdown: historyTransferCase.noIdBody, markdown: historyTransferCase.after, historyMarkdown: earlierLegacyHistory,
  });
  const [record] = props().state.document.historyGroups.flatMap(({ tasks }) => tasks);
  assert.equal(record.notePath, path);
  assert.equal(record.id, undefined);
  assert.equal((await props().onCleanCompleted()).moved, 0);
  assert.equal(vault.getFileByPath(path), note);
  assert.deepEqual(trashed, []);
});

test("012 прежний полный ID не заменяет исчезнувшую запись нового ID после записи ТЗ", async (t) => {
  const { path, earlierHistory, bothHistories, body, row } = reusedArchiveCase;
  const { after } = historyTransferCase;
  const before = `${after}${row}`;
  const { controls, props, history, vault } = await openHistoryFixture(t, {
    taskNotePath: path, taskMarkdown: body, markdown: before, historyMarkdown: bothHistories,
  });
  let isHistoryChanged = false;
  controls.afterSourceCallback = async () => {
    controls.afterSourceCallback = undefined;
    await vault.process(history, () => earlierHistory);
    isHistoryChanged = true;
  };
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 0);
  assert.equal(result.failures.length, 1);
  assert.equal(isHistoryChanged, true);
  assert.equal(controls.markdown, before);
  assert.equal(await vault.read(history), earlierHistory);
  assert.equal((await props().onMoveToHistory()).moved, 1);
  assert.equal(await vault.read(history), bothHistories);
});

test("012 очистка сохраняет полный ID, название и день новой архивной записи", async (t) => {
  const { id, title, path, day, history: historyMarkdown, body } = markedHistoryCase;
  const { props, vault, emitModify, trashed } = await openHistoryFixture(t, {
    markdown: historyTransferCase.after, historyMarkdown,
  });
  const file = await vault.create(path, body);
  await emitModify(file);
  const result = await props().onCleanCompleted();
  assert.equal(result.moved, 1, JSON.stringify(result.failures));
  assert.deepEqual(trashed.map((entry) => entry.path), [path]);
  const [record] = props().state.document.historyGroups.flatMap(({ tasks }) => tasks);
  assert.equal(record.notePath, undefined);
  assert.equal(record.id, id);
  assert.equal(record.title, title);
  assert.equal(record.completedAt, day);
});

test("012 очистка защищает полный ID в ТЗ при недоступном адресе и неразобранной строке", async (t) => {
  const { path, history: historyMarkdown, body, staleCurrentRows, unrelatedCurrentRow } = markedHistoryCase;
  const { after } = historyTransferCase;
  const { controls, props, vault, note, emitModify, trashed } = await openHistoryFixture(t, {
    taskNotePath: path, taskMarkdown: body, markdown: after, historyMarkdown,
  });
  for (const row of staleCurrentRows) {
    controls.markdown = `${after}${row}`;
    await emitModify();
    assert.equal((await props().onCleanCompleted()).moved, 0);
    assert.equal(vault.getFileByPath(path), note);
    assert.deepEqual(trashed, []);
  }
  controls.markdown = `${after}${unrelatedCurrentRow}`;
  await emitModify();
  assert.equal((await props().onCleanCompleted()).moved, 1);
  assert.deepEqual(trashed.map((entry) => entry.path), [path]);
});

test("012 перенос из активной папки берёт имя файла при устаревшем completion_name", async (t) => {
  const { original, archived, staleNames, withStaleName } = historyActiveFilenameCase;
  const { taskBody, historyWithRecordedId } = historyTransferCase;
  for (const name of staleNames) {
    const body = withStaleName(taskBody, name);
    const { props, history, note, vault } = await openHistoryFixture(t, { isArchived: false, taskMarkdown: body });
    assert.equal(note.path, original);
    const result = await props().onMoveToHistory();
    assert.equal(result.moved, 1, JSON.stringify(result.failures));
    assert.equal(note.path, archived);
    assert.equal(await vault.read(note), body);
    assert.equal(await vault.read(history), historyWithRecordedId);
  }
});

test("012 история блокирует неверный маркер и подмену файла с тем же коротким суффиксом", async (t) => {
  const { path, id, history: historyMarkdown, invalidHistories, body, foreignBody } = markedHistoryCase;
  const { props, vault, history, emitCreate, emitModify } = await openHistoryFixture(t, {
    markdown: historyTransferCase.after, historyMarkdown,
  });
  const file = await vault.create(path, foreignBody);
  await emitCreate(file);
  const record = () => props().state.document.historyGroups.flatMap(({ tasks }) => tasks)[0];
  assert.equal(record().notePath, undefined);
  assert.equal(record().id, id);
  await vault.process(file, () => body);
  await emitModify(file);
  assert.equal(record().notePath, path);
  for (const invalid of invalidHistories) {
    await vault.process(history, () => invalid);
    await emitModify(history);
    assert.equal(record().notePath, undefined);
    assert.equal(record().id, undefined);
    assert.equal((await props().onCleanCompleted()).moved, 0);
  }
});

test("012 перенос дополняет однозначную старую ссылку полным ID и повторяется без дубля", async (t) => {
  const { path, body, row, unmarkedHistory, history: expected } = markedHistoryCase;
  const { after } = historyTransferCase;
  const { controls, props, history, vault } = await openHistoryFixture(t, {
    taskNotePath: path, taskMarkdown: body, markdown: `${after}${row}`, historyMarkdown: unmarkedHistory,
  });
  controls.beforeProcess = () => { throw new Error(historyTransferCase.beforeFailure); };
  const partial = await props().onMoveToHistory();
  assert.equal(partial.moved, 0);
  assert.equal(await vault.read(history), expected);
  assert.equal(controls.markdown, `${after}${row}`);
  controls.beforeProcess = undefined;
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 1, JSON.stringify(result.failures));
  assert.equal(await vault.read(history), expected);
  assert.equal(controls.markdown, after);
});

test("012 конкурентная подмена полного ID с тем же суффиксом восстанавливает текущую строку", async (t) => {
  const { path, body, row, history: expected, foreignHistory } = markedHistoryCase;
  const { after } = historyTransferCase;
  const before = `${after}${row}`;
  const { controls, props, history, vault, emitModify } = await openHistoryFixture(t, {
    taskNotePath: path, taskMarkdown: body, markdown: before, historyMarkdown: expected,
  });
  controls.afterSourceCallback = async () => {
    controls.afterSourceCallback = undefined;
    await vault.process(history, () => foreignHistory);
  };
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 0);
  assert.equal(result.failures.length, 1);
  assert.equal(controls.markdown, before);
  assert.equal(await vault.read(history), foreignHistory);
  assert.equal((await props().onMoveToHistory()).moved, 0);
  await vault.process(history, () => expected);
  await emitModify(history);
  assert.equal((await props().onMoveToHistory()).moved, 1);
  assert.equal(await vault.read(history), expected);
  assert.equal(controls.markdown, after);
});

test("012 пропавшие заметки с одинаковым префиксом различаются по полным ID, а конфликт блокирует очистку", async (t) => {
  const { conflictingHistory, duplicateIdHistory, path, id, foreignId, body, day } = markedHistoryCase;
  const { after, withPeriod, statistics } = historyTransferCase;
  const { props, history, vault, mounts, emitCreate, emitModify } = await openHistoryFixture(t, {
    markdown: withPeriod(after, statistics.rangedProperties), historyMarkdown: conflictingHistory,
  });
  const records = props().state.document.historyGroups.flatMap(({ tasks }) => tasks);
  assert.deepEqual(Array.from(records, (task) => task.id), [id, foreignId]);
  assert.ok(records.every((task) => task.notePath === undefined && task.completedAt === day));
  await props().onOpenStatistics();
  assert.match(mounts.at(-1).markup, historyCleanupCase.twoCompleted);
  const file = await vault.create(path, body);
  await emitCreate(file);
  assert.equal((await props().onCleanCompleted()).moved, 0);
  await vault.process(history, () => duplicateIdHistory);
  await emitModify(history);
  assert.equal((await props().onCleanCompleted()).moved, 0);
  assert.equal(vault.getFileByPath(path), file);
});

test("перенос добавляет день существующей строке истории с сохранением текста и ссылки", async (t) => {
  const { month, day } = historyTransferCase;
  const { taskPath } = archiveTaskCase;
  const line = `- [x] [[${taskPath}|Мой _черновик_]] %% Моя пометка %%`;
  const previous = `${month}\n\n### Мастерская\n- [x] Соседняя задача\n${line}`;
  const { props, history, vault } = await openHistoryFixture(t, { historyMarkdown: previous });
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 1, JSON.stringify(result.failures));
  const saved = await vault.read(history);
  assert.match(saved, /### Мастерская\n- \[x\] Соседняя задача/u);
  assert.ok(saved.includes(`### ${day}\n\n#### [[Мастерская/Мастерская.md]]\n${line}`));
  const rows = props().state.document.historyGroups.flatMap(({tasks}) => tasks);
  const [linked, duplicate] = rows.filter(({ notePath }) => notePath === taskPath);
  assert.equal(linked?.completedAt, day);
  assert.equal(linked.isCompletionRecorded, true);
  assert.equal(duplicate, undefined);
});

test("неоднозначная существующая запись без дня сохраняется вместе с текущей строкой", async (t) => {
  const row = `- [x] ${historyTransferCase.markdownLink}\n`;
  const project = "### Мастерская";
  const sections = [
    `${project}\n${row}${row}`,
    `${project}\n- Задачи проекта:\n    ${row}`,
    `### 2026-11-27\n#### Мастерская\n${row}\n### 2026-11-29\n#### Мастерская\n${row}`,
    `### ${historyTransferCase.day}\n#### [[Мастерская/Мастерская.md]]\nТекст дня\n\n${project}\nВидимый текст проекта\n\n` +
      `${row.trimEnd()} %% Начало комментария\nПродолжение\n%%\n`,
  ];
  for (const section of sections) {
    const previous = `${historyTransferCase.month}\n\n${section}`;
    const { props, history, vault, controls } = await openHistoryFixture(t, { historyMarkdown: previous });
    const result = await props().onMoveToHistory();
    assert.equal(result.moved, 0);
    assert.equal(result.failures.length, 1);
    assert.equal(controls.markdown, historyTransferCase.before);
    assert.equal(await vault.read(history), previous);
  }
});

test("пакет после двух вставок сохраняет прежний день и восстанавливает строку при его потере", async (t) => {
  const { month, taskBody, day, after } = historyTransferCase;
  const priorDay = "2026-11-27";
  const third = archiveTaskCase.taskPath;
  const paths = ["Первый новый", "Второй новый"].map((title) => `${archiveTaskCase.folder}/${title}.md`);
  const row = (path) => `- [x] [[${path}]]\n`;
  const thirdRow = row(third);
  const previous = `${month}\n\n### ${priorDay}\n\n#### [[Мастерская/Мастерская.md]]\n${thirdRow}`;
  const { props, history, vault, controls, emitModify } = await openHistoryFixture(t, { historyMarkdown: previous });
  for (const [index, path] of paths.entries())
    await vault.create(path, taskBody.replace("tsk_example", `tsk_prior_day_${index}`));
  controls.markdown = `${after}${paths.map(row).join("")}${thirdRow}`;
  await emitModify();
  let written = 0;
  controls.afterSourceCallback = async () => {
    if (++written !== 3) return;
    controls.afterSourceCallback = undefined;
    await vault.process(history, (markdown) => markdown.replace(`### ${priorDay}`, "### Изменённый заголовок"));
  };
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 2, JSON.stringify(result.failures));
  assert.equal(result.failures.length, 1);
  assert.equal(controls.markdown, `${after}${thirdRow}`);
  const saved = await vault.read(history);
  assert.ok(saved.includes(`### Изменённый заголовок\n\n#### [[Мастерская/Мастерская.md]]\n${thirdRow}`));
  assert.ok(saved.includes(`### ${day}`));
  for (const [index, path] of paths.entries()) assert.ok(saved.includes(historyTaskLine(path, `tsk_prior_day_${index}`)));
  const restored = await vault.process(history, (markdown) => markdown.replace("### Изменённый заголовок", `### ${priorDay}`));
  assert.equal((await props().onMoveToHistory()).moved, 1);
  assert.equal(await vault.read(history), restored);
  const rows = props().state.document.historyGroups.flatMap(({tasks}) => tasks);
  const [linked, duplicate] = rows.filter(({ notePath }) => notePath === third);
  assert.equal(linked?.completedAt, priorDay);
  assert.equal(duplicate, undefined);
});

test("вторая дата после callback восстанавливает текущую строку, повтор после исправления не создаёт дубль", async (t) => {
  const { original, inserted } = historyDateConflictCase;
  const { before, after, day } = historyTransferCase;
  const { props, history, vault, controls } = await openHistoryFixture(t, { historyMarkdown: original });
  const conflicting = `${inserted}${original}`;
  controls.afterSourceCallback = async () => {
    controls.afterSourceCallback = undefined;
    await vault.process(history, (markdown) => `${inserted}${markdown}`);
  };
  const first = await props().onMoveToHistory();
  assert.equal(first.moved, 0);
  assert.equal(first.failures.length, 1);
  assert.equal(controls.markdown, before);
  assert.equal(await vault.read(history), conflicting);
  const blocked = await props().onMoveToHistory();
  assert.equal(blocked.moved, 0);
  assert.equal(blocked.failures.length, 1);
  assert.equal(controls.markdown, before);
  assert.equal(await vault.read(history), conflicting);
  await vault.process(history, () => original);
  assert.equal((await props().onMoveToHistory()).moved, 1);
  assert.equal(controls.markdown, after);
  assert.equal(await vault.read(history), original);
  const rows = props().state.document.historyGroups.flatMap(({tasks}) => tasks);
  const [linked, duplicate] = rows.filter(({ notePath }) => notePath === archiveTaskCase.taskPath);
  assert.equal(linked?.completedAt, day);
  assert.equal(duplicate, undefined);
});

test("перенос в историю сначала проверяет историю, а повтор удаляет строку без дубля", async (t) => {
  const { props, controls, vault, history, mounts, renames, writes } = await openHistoryFixture(t);
  assert.equal(typeof props().onMoveToHistory, "function");
  assert.match(mounts.at(-1).markup, historyTransferCase.confirm);
  assert.doesNotMatch(mounts.at(-1).markup, historyTransferCase.missingMove);
  controls.beforeProcess = () => { throw new Error(historyTransferCase.beforeFailure); };
  const first = await props().onMoveToHistory();
  assert.equal(first.moved, 0);
  assert.equal(first.failures.length, 1);
  assert.equal(controls.markdown, historyTransferCase.before);
  const saved = await vault.read(history);
  assert.ok(saved.startsWith(historyTransferCase.history));
  assert.ok(saved.includes(historyTransferCase.month));
  assert.ok(saved.includes(archiveTaskCase.taskPath));
  assert.deepEqual(writes, []);
  controls.beforeProcess = undefined;
  const repeated = await props().onMoveToHistory();
  assert.deepEqual(structuredClone(repeated), { moved: 1, failures: [] });
  assert.equal(await vault.read(history), saved);
  assert.equal(controls.markdown, historyTransferCase.after);
  assert.deepEqual(renames, []);
  const { historyGroups } = props().state.document;
  assert.equal(historyGroups.flatMap(({tasks}) => tasks).filter(({completedAt})=>completedAt === historyTransferCase.day).length, 1);
});

test("перенос в историю сохраняет файл при коллизии и архивирует старую заметку при повторе", async (t) => {
  const { controls, props, history, vault, note, renames } = await openHistoryFixture(t, { isArchived: false });
  const { completedPath, occupiedCompletedPath } = completionArchiveCase;
  controls.updateLinksAfterRename = false;
  controls.unindexedPaths = [completedPath, occupiedCompletedPath];
  const [task] = props().state.document.groups[0].tasks;
  const blocked = await props().onMoveToHistory(task);
  assert.equal(blocked.moved, 0);
  assert.equal(await vault.read(history), historyTransferCase.history);
  assert.equal(note.path, renameTaskCase.oldPath);
  assert.equal(controls.markdown, historyTransferCase.working);
  controls.unindexedPaths = [completedPath];
  assert.deepEqual(structuredClone(await props().onMoveToHistory(task)), { moved: 1, failures: [] });
  assert.equal(note.path, occupiedCompletedPath);
  assert.equal(controls.taskMarkdown, historyTransferCase.taskBody);
  assert.equal(controls.markdown, historyTransferCase.after);
  assert.deepEqual(renames, [occupiedCompletedPath]);
});

test("история читает старый Markdown и текстовую задачу, однократный перенос использует существующую ссылку", async (t) => {
  const { historyWithMarkdown, legacyProjectTitle, legacyCompletionTitle, day } = historyTransferCase;
  const { props, vault, history, controls } = await openHistoryFixture(t, {
    historyMarkdown: historyWithMarkdown, markdown: `${historyTransferCase.before}${historyTransferCase.secondRow}`,
  });
  const { document } = props().state;
  const { historyGroups } = document;
  const [text, linked] = historyGroups;
  assert.equal(text.title, legacyProjectTitle);
  assert.equal(text.tasks[0].title, legacyCompletionTitle);
  assert.equal(linked.tasks[0].completedAt, day);
  assert.equal(linked.tasks[0].notePath, archiveTaskCase.taskPath);
  const [selection] = document.groups[0].tasks;
  const result = await props().onMoveToHistory(selection);
  assert.equal(result.moved, 1);
  assert.equal(controls.markdown, `${historyTransferCase.after}${historyTransferCase.secondRow}`);
  assert.equal(await vault.read(history), historyTransferCase.historyWithRecordedMarkdown);
});

test("архивация чинит уже записанную ссылку истории при отключённом автообновлении", async (t) => {
  const { controls, props, history, vault } = await openHistoryFixture(t, {
    isArchived: false, historyMarkdown: historyTransferCase.historyWithOldMarkdown,
  });
  controls.updateLinksAfterRename = false;
  controls.unindexedPaths = [completionArchiveCase.completedPath];
  assert.equal((await props().onMoveToHistory()).moved, 1);
  assert.equal(await vault.read(history), historyTransferCase.historyWithRecordedSuffixId);
});

test("экран истории открывается из панели и стрелка возвращает к списку одним шагом", async (t) => {
  const { activeLeaf, props, mounts, note, openedNotes } = await openHistoryFixture(t, {
    historyMarkdown: historyTransferCase.historyWithMarkdown,
  });
  const current = () => mounts.at(-1).markup;
  assert.match(current(), /Перенести выполненные в историю<\/button>\s*<button[^>]*aria-label="История"/u);
  assert.match(current(), /В работе <span[^>]*>1 задача/u);
  const { type } = activeLeaf.getViewState();
  await activeLeaf.openFile(note);
  activeLeaf.history.length = 0;
  await activeLeaf.setViewState({ type });
  activeLeaf.view.contentEl.scrollTop = 320;
  await props().onOpenHistory();
  assert.match(current(), /Назад к текущим задачам/u);
  assert.match(current(), /Октябрь 2026/u);
  assert.doesNotMatch(current(), /Период 12\.10-18\.10\.2026/u);
  assert.match(current(), /Старая текстовая задача/u);
  assert.match(current(), /Ноябрь 2026/u);
  activeLeaf.pinned = true;
  await props().onOpenHistoryNote(note.path);
  assert.equal(openedNotes.at(-1), note.path);
  assert.equal(activeLeaf.getViewState().state.screen, "history");
  await props().onBackFromHistory();
  assert.equal(props().historyReturnScroll, 320);
  await activeLeaf.goForward();
  assert.match(current(), /Назад к текущим задачам/u);
  const historyPeriod = { start: "2026-11-29", end: "2026-11-29" };
  await props().onChangeHistoryPeriod(historyPeriod);
  activeLeaf.pinned = false;
  await props().onOpenHistoryNote(note.path);
  assert.equal(activeLeaf.getViewState().state.file, note.path);
  await activeLeaf.goBack();
  assert.equal(props().historyPeriod?.start, historyPeriod.start);
  await props().onBackFromHistory();
  assert.doesNotMatch(current(), /Назад к текущим задачам/u);
  assert.equal(activeLeaf.history.length, 1);
  await activeLeaf.goBack();
  assert.equal(activeLeaf.getViewState().state.file, note.path);
});

test("штатный Back восстанавливает прокрутку и исходную ссылку истории после заметки", async (t) => {
  const { activeLeaf, props, note } = await openHistoryFixture(t, { historyMarkdown: historyTransferCase.historyWithMarkdown });
  const listScroll = 240;
  const historyScroll = 640;
  const openMonths = ["2026-11", "2026-10"];
  activeLeaf.view.contentEl.scrollTop = listScroll;
  await props().onOpenHistory();
  assert.equal(props().historyPosition, undefined);
  const originalView = activeLeaf.view;
  const task = props().state.document.historyGroups.flatMap(({tasks}) => tasks).find(({notePath}) => notePath === note.path);
  const { link, line, title } = task;
  const origin = { line, title, openMonths };
  const position = { scrollTop: historyScroll, focus: { link, line, title }, openMonths };
  const period = { start: "2026-11-29", end: "2026-11-29" };
  await props().onChangeHistoryPeriod(period);
  originalView.contentEl.scrollTop = historyScroll;
  await props().onOpenHistoryNote(link, false, origin);
  assert.deepEqual(structuredClone(activeLeaf.history.at(-1).ephemeralState.historyNotePosition), position);
  await activeLeaf.goBack();
  assert.notEqual(activeLeaf.view, originalView);
  assert.deepEqual(structuredClone(props().historyPosition), position);
  assert.deepEqual(structuredClone(props().historyPeriod), period);
  assert.equal(props().historyReturnScroll, listScroll);
  await props().onBackFromHistory();
  await activeLeaf.goForward();
  assert.equal(props().isHistoryOpen, true);
  assert.equal(props().historyPosition, undefined);

  activeLeaf.pinned = true;
  activeLeaf.view.contentEl.scrollTop = historyScroll;
  await props().onOpenHistoryNote(link, false, origin);
  assert.equal(activeLeaf.view.contentEl.scrollTop, historyScroll);
  assert.equal(activeLeaf.getViewState().ephemeralState.historyNotePosition, undefined);
});

test("повторный штатный Back после Forward восстанавливает актуальную позицию истории", async (t) => {
  const { activeLeaf, props, note } = await openHistoryFixture(t, { historyMarkdown: historyTransferCase.historyWithMarkdown });
  const listScroll = 240;
  const { type } = activeLeaf.getViewState();
  await activeLeaf.openFile(note);
  await activeLeaf.setViewState({ type });
  activeLeaf.view.contentEl.scrollTop = listScroll;
  await props().onOpenHistory();
  const task = props().state.document.historyGroups.flatMap(({tasks}) => tasks).find(({notePath}) => notePath === note.path);
  const { link, line, title } = task;
  const focus = { link, line, title };
  const period = { start: "2026-11-29", end: "2026-11-29" };
  await props().onChangeHistoryPeriod(period);
  activeLeaf.view.contentEl.scrollTop = 640;
  await props().onOpenHistoryNote(link, false, { line, title, openMonths: ["2026-11"] });
  await activeLeaf.goBack();
  assert.deepEqual(structuredClone(props().historyPosition), { scrollTop: 640, focus, openMonths: ["2026-11"] });

  for (const [scrollTop, openMonths] of [[910, ["2026-11", "2026-10"]], [420, ["2026-11"]]]) {
    const { contentEl } = activeLeaf.view;
    contentEl.scrollTop = scrollTop;
    contentEl.querySelector = () => ({
      ownerDocument: { activeElement: null },
      querySelectorAll: () => openMonths.map((historyMonth) => ({ open: true, dataset: { historyMonth } })),
    });
    await activeLeaf.goForward();
    assert.equal(activeLeaf.getViewState().state.file, note.path);
    await activeLeaf.goBack();
    assert.deepEqual(structuredClone(props().historyPosition), { scrollTop, focus, openMonths });
    assert.deepEqual(structuredClone(props().historyPeriod), period);
    assert.equal(props().historyReturnScroll, listScroll);
  }

  await props().onBackFromHistory();
  await activeLeaf.goBack();
  assert.equal(activeLeaf.getViewState().state.file, note.path);
  await activeLeaf.goForward();
  assert.equal(props().isHistoryOpen, false);
  await activeLeaf.goForward();
  assert.equal(props().isHistoryOpen, true);
  assert.equal(props().historyPosition, undefined);
  assert.deepEqual(structuredClone(props().historyPeriod), period);
});

test("открытая история показывает недоступность исходной заметки и сохраняет возврат", async (t) => {
  const { activeLeaf, controls, props, mounts, emitModify } = await openHistoryFixture(t);
  await props().onOpenHistory();
  const { state: { document: { sourcePath } } } = props();
  const screen = () => historyScreen(mounts.at(-1).markup);
  assert.match(screen(), /Старая текстовая задача/u);

  controls.sourceAvailable = false;
  await emitModify();
  assert.match(screen(), /role="alert">Заметка «Текущие задачи\.md» не найдена в этом хранилище\.<\/p>/u);
  assert.doesNotMatch(screen(), /В истории пока нет задач/u);

  controls.sourceAvailable = true;
  controls.onRead = ({ path }) => {
    if (path === sourcePath) throw new Error("Источник недоступен для чтения");
  };
  await emitModify();
  assert.match(screen(), /role="alert">Не удалось прочитать «Текущие задачи\.md»\.<\/p>/u);
  assert.doesNotMatch(screen(), /В истории пока нет задач/u);
  assert.match(screen(), /<button(?![^>]*\bdisabled\b)[^>]*aria-label="Назад к текущим задачам"/u);
  await props().onBackFromHistory();
  assert.equal(activeLeaf.getViewState().state.screen, undefined);

  controls.onRead = undefined;
  await emitModify();
  await props().onOpenHistory();
  assert.match(screen(), /Старая текстовая задача/u);
});

test("история показывает загрузку до получения результата и сохраняет стрелку", async (t) => {
  const { props, mounts } = await openHistoryFixture(t);
  await props().onOpenHistory();
  const { element } = mounts.at(-1);
  const pending = cloneElement(element, { state: { kind: "loading" } });
  const screen = historyScreen(renderToStaticMarkup(pending));
  assert.match(screen, /role="status">Читаю заметку…<\/p>/u);
  assert.doesNotMatch(screen, /В истории пока нет задач/u);
  assert.match(screen, /<button(?![^>]*\bdisabled\b)[^>]*aria-label="Назад к текущим задачам"/u);
});

test("фильтр истории независим, включает границы и отслеживает правки и перенос", async (t) => {
  const { activeLeaf, controls, props, mounts, vault, history, note, emitModify } = await openHistoryFixture(t);
  const current = () => mounts.at(-1).markup;
  await props().onOpenHistory();
  const before = props().state.document.period;
  assert.match(current(), /Старая текстовая задача/u);
  await props().onChangeHistoryPeriod({ start: "2026-11-28", end: "2026-11-29" });
  assert.match(current(), /За этот период выполненных задач в истории нет/u);
  assert.deepEqual(props().state.document.period, before);
  await activeLeaf.goBack();
  assert.equal((await props().onMoveToHistory()).moved, 1);
  assert.match(current(), /В работе <span[^>]*>0 задач/u);
  await props().onOpenHistory();
  assert.match(current(), /datetime="2026-11-29"/iu);
  assert.doesNotMatch(current(), /Старая текстовая задача/u);
  controls.taskMarkdown = controls.taskMarkdown.replace("2026-11-29", "2026-11-28");
  note.stat.mtime++;
  await emitModify(note);
  assert.match(current(), /datetime="2026-11-29"/iu);
  assert.doesNotMatch(current(), /datetime="2026-11-28"/iu);
  await props().onChangeHistoryPeriod(undefined);
  assert.match(current(), /Старая текстовая задача/u);
  assert.match(current(), /<details[^>]+open=""/u);
  await vault.process(history, () => "");
  await emitModify(history);
  assert.match(current(), /В истории пока нет задач/u);
  await activeLeaf.goBack();
  await props().onOpenStatistics();
  assert.deepEqual(props().state.document.period, before);
  assert.match(current(), /class="pfa-stats-period">1–3 декабря/u);
});

test("история читает старый день и проект без заголовков недель и подстановки completed_at", async (t) => {
  const { taskPath } = archiveTaskCase;
  const legacyWeek = "Неделя 31.08–06.09";
  const legacyDate = "2026-09-06";
  const legacyProject = "Сделаны задачи по контенту";
  const historyMarkdown = `## ${legacyWeek}\n\n### ${legacyDate}\n\n#### ${legacyProject}\n- [x] [[${taskPath}]]\n\n` +
    "## Период 12.10-18.10.2026\n### Проект\n- [x] Из октябрьского периода\n\n" +
    "## Период 26.10-01.11.2026\n### Проект\n- [x] Период на границе месяцев\n";
  const { props, mounts } = await openHistoryFixture(t, { historyMarkdown, taskMarkdown: "Заметка без даты выполнения" });
  const [group] = props().state.document.historyGroups;
  assert.equal(group.tasks[0].completedAt, undefined);
  await props().onOpenHistory();
  const markup = mounts.at(-1).markup;
  for (const context of [legacyDate, legacyProject, "Сентябрь 2026", "Октябрь 2026", "Без даты выполнения"]) assert.ok(markup.includes(context), context);
  assert.doesNotMatch(markup, /Неделя 31\.08|Период 12\.10|Период 26\.10/u);
  assert.match(markup, /data-history-month="2026-10"[^>]*>[\s\S]*?Из октябрьского периода[\s\S]*?<\/details>/u);
  assert.match(markup, /Без даты выполнения[\s\S]*?Период на границе месяцев/u);
  await props().onChangeHistoryPeriod({ start: legacyDate, end: legacyDate });
  assert.match(mounts.at(-1).markup, /За этот период выполненных задач в истории нет/u);
});

test("история группирует нормализованный Markdown и показывает одинаковую дату в обоих режимах", async (t) => {
  const { taskPath } = archiveTaskCase;
  const historyMarkdown = `## 2026-09\n\n### 2026-09-06\n\n#### Исходный проект\n` +
    `- [x] Задача в исходном дне\n- [x] [[${taskPath}|Со свойством]]\n\n` +
    "### Проект без дня\n- [x] Задача только с месяцем\n\n" +
    "### 2026-10-06\n#### Проект с несовпадающей датой\n- [x] Задача с неверным днём\n\n" +
    "## Без даты выполнения\n### Другой проект\n- [x] Задача без месяца\n";
  const { activeLeaf, props, mounts } = await openHistoryFixture(t, { historyMarkdown });
  const monthBlock = (markup, month) => markup.split(`data-history-month="${month}"`)[1]?.split("</details>")[0] ?? "";
  await props().onOpenHistory();
  const full = mounts.at(-1).markup;
  const september = monthBlock(full, "2026-09");
  assert.match(september, /dateTime="2026-09-06">6 сентября 2026/u);
  assert.match(september, /Исходный проект: <\/span>Задача в исходном дне/u);
  assert.match(september, /Проект без дня: <\/span>Задача только с месяцем/u);
  assert.match(september, /Задача с неверным днём/u);
  assert.equal([...september.matchAll(/<time\b/gu)].length, 1);
  assert.doesNotMatch(september, /Задача без месяца/u);
  assert.match(september, /Черновик/u);
  assert.doesNotMatch(september, /Со свойством/u);
  assert.equal(monthBlock(full, "2026-11"), "");
  assert.equal([...full.matchAll(/Без даты выполнения/gu)].length, 1);
  assert.match(full, /Без даты выполнения[\s\S]*?Задача без месяца/u);
  await props().onChangeHistoryPeriod({ start: "2026-09-06", end: "2026-09-06" });
  const date = /<time dateTime="2026-09-06">([^<]+)<\/time>/u;
  const filtered = historyScreen(mounts.at(-1).markup);
  assert.equal(date.exec(filtered)?.[1], date.exec(september)?.[1]);
  assert.match(filtered, /6 сентября 2026/u);
  assert.match(filtered, /Задача в исходном дне[\s\S]*?Черновик/u);
  assert.doesNotMatch(filtered, /Задача только с месяцем|Задача с неверным днём/u);
  await props().onChangeHistoryPeriod({ start: "2026-11-29", end: "2026-11-29" });
  assert.match(mounts.at(-1).markup, /За этот период выполненных задач в истории нет/u);
  await activeLeaf.goBack();
  assert.equal((await props().onChangePeriod({ start: "2026-09-06", end: "2026-09-06" })).ok, true);
  await props().onOpenStatistics();
  assert.match(mounts.at(-1).markup, /2 из 2 задач выполнено/u);
});

test("перенесённая дата сохраняется после правки свойства и удаления заметки", async (t) => {
  const { after, day, taskBody, month } = historyTransferCase;
  const { activeLeaf, controls, props, history, mounts, vault, createdNotes, emitModify, emitDelete, emitIndexed } = await openHistoryFixture(t);
  const title = "Запись с сохранённой датой";
  const path = `${archiveTaskCase.folder}/${title}.md`;
  const file = await vault.create(path, taskBody);
  controls.markdown = `${after}- [x] [[${path}]]\n`;
  await emitModify();
  assert.equal((await props().onMoveToHistory()).moved, 1);
  const saved = await vault.read(history);
  assert.ok(saved.includes(`${month}\n\n### ${day}\n\n#### [[Мастерская/Мастерская.md]]\n- [x] [[${path}]]`));
  const period = { start: day, end: day };
  await props().onOpenHistory();
  await props().onChangeHistoryPeriod(period);
  const current = () => historyScreen(mounts.at(-1).markup);
  assert.match(current(), /<a href="[^"]+">Запись с сохранённой датой<\/a>/u);
  await vault.process(file, (markdown) => markdown.replace(day, "2026-11-28"));
  await emitModify(file);
  assert.match(current(), /dateTime="2026-11-29"/u);
  await emitIndexed(path, file);
  createdNotes.delete(path);
  await emitDelete(file);
  assert.match(current(), /dateTime="2026-11-29"/u);
  assert.match(current(), /Запись с сохранённой датой/u);
  assert.doesNotMatch(current(), /<a[^>]*>Запись с сохранённой датой/u);
  assert.equal(await vault.read(history), saved);
  await activeLeaf.goBack();
  assert.equal((await props().onChangePeriod(period)).ok, true);
  await props().onOpenStatistics();
  assert.match(mounts.at(-1).markup, /1 из 1 задач выполнено/u);
});

test("скрытые ссылки в YAML и комментариях не подтверждают запись истории", async (t) => {
  for (const historyMarkdown of historyTransferCase.hiddenHistories) {
    const { props, history, vault } = await openHistoryFixture(t, { historyMarkdown });
    const count = () => props().state.document.historyGroups.flatMap(({tasks}) => tasks).length;
    assert.equal(count(), 1);
    assert.equal((await props().onMoveToHistory()).moved, 1);
    const saved = await vault.read(history);
    assert.ok(saved.startsWith(historyMarkdown));
    assert.ok(saved.includes(historyTransferCase.month));
    assert.equal(count(), 2);
  }
});

test("отступный YAML, отступный код и inline-код не подтверждают ссылку истории", async (t) => {
  for (const { markdown, visible } of historyTransferCase.concealedReferences) {
    const { props, history, vault } = await openHistoryFixture(t, { historyMarkdown: markdown });
    const rows = () => props().state.document.historyGroups.flatMap(({tasks}) => tasks);
    assert.equal(rows().length, visible);
    assert.ok(rows().every(({notePath}) => !notePath));
    assert.equal((await props().onMoveToHistory()).moved, 1);
    assert.ok((await vault.read(history)).startsWith(markdown));
    assert.equal(rows().length, visible + 1);
  }
});

test("перенос отличает отмеченную строку от кода внутри списка CommonMark", async (t) => {
  for (const { name, markdown, visible } of historyTransferCase.concealedCommonMarkHistories) {
    await t.test(name, async () => {
      const { props, history, vault } = await openHistoryFixture(t, { historyMarkdown: markdown });
      const rows = () => props().state.document.historyGroups.flatMap(({tasks}) => tasks);
      const initial = rows();
      const result = await props().onMoveToHistory();
      assert.equal(result.moved, 1, JSON.stringify(result.failures));
      const saved = await vault.read(history);
      assert.ok(saved.startsWith(markdown) && saved.length > markdown.length);
      assert.equal(initial.length, visible);
      assert.ok(initial.every(({notePath}) => !notePath));
      assert.equal(rows().filter(({notePath}) => notePath === archiveTaskCase.taskPath).length, 1);
    });
  }
});

test("перенос использует существующую видимую ссылку после вложений CommonMark", async (t) => {
  for (const { name, markdown } of historyTransferCase.visibleCommonMarkHistories) {
    await t.test(name, async () => {
      const { props, history, vault } = await openHistoryFixture(t, {
        historyMarkdown: markdown, taskMarkdown: "Заметка без даты выполнения",
      });
      const rows = () => props().state.document.historyGroups.flatMap(({tasks}) => tasks);
      assert.equal((await props().onMoveToHistory()).moved, 1);
      assert.equal(await vault.read(history), markdown);
      assert.equal(rows().filter(({notePath}) => notePath === archiveTaskCase.taskPath).length, 1);
    });
  }
});

test("перенос сохраняет вики-ссылки с подчёркиваниями в пути в начале и продолжении пакета", async (t) => {
  const { after, taskBody } = historyTransferCase;
  const paths = ["_Черновик_", "__Продолжение__"].map((name) => `${archiveTaskCase.folder}/${name}.md`);
  const { controls, props, history, vault, emitModify } = await openHistoryFixture(t);
  for (const [index, path] of paths.entries())
    await vault.create(path, taskBody.replace("tsk_example", `tsk_formatted_${index}`));
  controls.markdown = `${after}${paths.map((path) => `- [x] [[${path}]]\n`).join("")}`;
  await emitModify();
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, paths.length, JSON.stringify(result.failures));
  assert.equal(controls.markdown, after);
  const rows = props().state.document.historyGroups.flatMap(({tasks}) => tasks);
  const saved = await vault.read(history);
  for (const path of paths) {
    assert.ok(saved.includes(`[[${path}]]`));
    assert.equal(rows.filter(({notePath}) => notePath === path).length, 1);
  }
});

test("перенос использует прежнюю вики-ссылку с подчёркиваниями в псевдониме", async (t) => {
  const { historyWithFormattedAlias } = historyTransferCase;
  const { props, history, vault } = await openHistoryFixture(t, { historyMarkdown: historyWithFormattedAlias });
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 1, JSON.stringify(result.failures));
  assert.equal(await vault.read(history), historyTransferCase.historyWithRecordedAlias);
  const rows = props().state.document.historyGroups.flatMap(({tasks}) => tasks);
  const [linked, duplicate] = rows.filter(({notePath}) => notePath === archiveTaskCase.taskPath);
  assert.equal(linked?.title, renameTaskCase.oldTitle);
  assert.equal(duplicate, undefined);
});

test("потеря подтверждённой ссылки после callback возвращает строку и сохраняет параллельную правку", async (t) => {
  const { props, controls, vault, history } = await openHistoryFixture(t);
  controls.afterSourceCallback = async () => {
    controls.afterSourceCallback = undefined;
    await vault.process(history, () => historyTransferCase.history);
  };
  controls.afterSourceWrite = () => {
    controls.afterSourceWrite = undefined;
    controls.markdown += historyTransferCase.concurrentEdit;
    controls.beforeProcess = () => {
      controls.beforeProcess = undefined;
      throw new Error(historyTransferCase.beforeFailure);
    };
  };
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 0);
  assert.equal(result.failures.length, 1);
  assert.equal(controls.markdown, `${historyTransferCase.before}${historyTransferCase.concurrentEdit}`);
  assert.equal((await props().onMoveToHistory()).moved, 1);
  assert.equal(controls.markdown, `${historyTransferCase.after}${historyTransferCase.concurrentEdit}`);
});

test("потеря сохранённой даты при сохранённой ссылке возвращает строку в текущие задачи", async (t) => {
  const { props, controls, vault, history, note } = await openHistoryFixture(t);
  controls.afterSourceCallback = async () => {
    controls.afterSourceCallback = undefined;
    await vault.process(history, (markdown) => markdown.replace(`### ${historyTransferCase.day}\n\n`, ""));
  };
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 0);
  assert.equal(result.failures.length, 1);
  assert.equal(controls.markdown, historyTransferCase.before);
  assert.ok((await vault.read(history)).includes(`[[${archiveTaskCase.taskPath}]]`));
  assert.equal(await vault.read(note), historyTransferCase.taskBody);
});

test("неустранимый отказ восстановления сообщает архивный путь и сохраняет файл", async (t) => {
  const { props, controls, vault, history, note } = await openHistoryFixture(t);
  controls.afterSourceCallback = async () => {
    controls.afterSourceCallback = undefined;
    await vault.process(history, () => historyTransferCase.history);
  };
  controls.afterSourceWrite = () => {
    controls.afterSourceWrite = undefined;
    controls.beforeProcess = () => { throw new Error(historyTransferCase.beforeFailure); };
  };
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 0);
  assert.equal(result.failures.length, 1);
  assert.ok(result.failures[0].message.includes(archiveTaskCase.taskPath));
  assert.equal(await vault.read(note), historyTransferCase.taskBody);
});

test("компенсация восстанавливает строку при изменении тела той же архивной задачи", async (t) => {
  const { props, controls, vault, history, note } = await openHistoryFixture(t);
  controls.afterSourceCallback = async () => {
    controls.afterSourceCallback = undefined;
    await vault.process(history, () => historyTransferCase.history);
    controls.taskMarkdown += historyTransferCase.concurrentTaskBody;
    note.stat.mtime++;
    note.stat.size = controls.taskMarkdown.length;
  };
  controls.afterSourceWrite = () => {
    controls.afterSourceWrite = undefined;
    controls.markdown += historyTransferCase.concurrentEdit;
  };
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 0);
  assert.equal(controls.markdown, `${historyTransferCase.before}${historyTransferCase.concurrentEdit}`);
  assert.equal(await vault.read(note), `${historyTransferCase.taskBody}${historyTransferCase.concurrentTaskBody}`);
  assert.equal((await props().onMoveToHistory()).moved, 1);
});

test("повтор заменяет устаревший журнал задачи без ID до архивации", async (t) => {
  const { withPeriod, working, statistics } = historyTransferCase;
  const { controls, props, history, vault, note, mounts, activeLeaf } = await openHistoryFixture(t, {
    isArchived: false, historyMarkdown: historyTransferCase.historyWithOldMarkdown,
    taskMarkdown: historyTransferCase.noIdBody, markdown: withPeriod(working, statistics.noPeriodProperties),
  });
  controls.updateLinksAfterRename = false;
  controls.beforeProcessHistory = () => {
    controls.beforeProcessHistory = undefined;
    controls.taskMarkdown += historyTransferCase.concurrentTaskBody;
    note.stat.mtime++;
    note.stat.size = controls.taskMarkdown.length;
  };
  assert.equal((await props().onMoveToHistory()).moved, 0);
  assert.equal(note.path, renameTaskCase.oldPath);
  await props().onOpenStatistics();
  assert.match(mounts.at(-1).markup, statistics.all);
  await activeLeaf.goBack();
  const repeated = await props().onMoveToHistory();
  assert.equal(repeated.moved, 1, JSON.stringify(repeated.failures));
  assert.equal(await vault.read(history), historyTransferCase.historyWithRecordedMarkdown);
  assert.equal(await vault.read(note), `${historyTransferCase.noIdBody}${historyTransferCase.concurrentTaskBody}`);
  await props().onOpenStatistics();
  assert.match(mounts.at(-1).markup, statistics.all);
});

test("повтор после архивирования и перезапуска исправляет подтверждённую прежнюю ссылку", async (t) => {
  const { withPeriod, working, statistics } = historyTransferCase;
  const { controls, props, history, vault, note } = await openHistoryFixture(t, {
    isArchived: false, historyMarkdown: historyTransferCase.historyWithOldMarkdown,
    taskMarkdown: historyTransferCase.noIdBody, markdown: withPeriod(working, statistics.noPeriodProperties),
  });
  const [selection] = props().state.document.groups[0].tasks;
  controls.updateLinksAfterRename = false;
  controls.beforeProcessHistory = async () => {
    if (note.path !== archiveTaskCase.taskPath) return;
    controls.beforeProcessHistory = undefined;
    await vault.process(history, (markdown) => `${historyTransferCase.concurrentEdit}${markdown}`);
  };
  assert.equal((await props().onMoveToHistory(selection)).moved, 0);
  const restarted = await openHistoryFixture(t, {
    isArchived: true, markdown: controls.markdown, historyMarkdown: await vault.read(history), taskMarkdown: historyTransferCase.noIdBody,
  });
  await restarted.props().onOpenStatistics();
  assert.match(restarted.mounts.at(-1).markup, statistics.all);
  await restarted.activeLeaf.goBack();
  assert.equal((await restarted.props().onMoveToHistory(selection)).moved, 1);
  assert.equal(await restarted.vault.read(restarted.history), `${historyTransferCase.concurrentEdit}${historyTransferCase.historyWithRecordedMarkdown}`);
  await restarted.props().onOpenStatistics();
  assert.match(restarted.mounts.at(-1).markup, statistics.all);
});

test("изменённый архивный файл без ID после перезапуска можно перенести после подтверждения ссылки", async (t) => {
  const { withPeriod, working, statistics, noIdBody, concurrentTaskBody, concurrentEdit, historyWithOldMarkdown } = historyTransferCase;
  const { controls, props, history, vault, note } = await openHistoryFixture(t, {
    isArchived: false, historyMarkdown: historyWithOldMarkdown,
    taskMarkdown: noIdBody, markdown: withPeriod(working, statistics.noPeriodProperties),
  });
  const [selection] = props().state.document.groups[0].tasks;
  controls.updateLinksAfterRename = false;
  controls.beforeProcessHistory = async () => {
    if (note.path !== archiveTaskCase.taskPath) return;
    controls.beforeProcessHistory = undefined;
    await vault.process(history, (markdown) => `${concurrentEdit}${markdown}`);
  };
  assert.equal((await props().onMoveToHistory(selection)).moved, 0);
  assert.equal(note.path, archiveTaskCase.taskPath);
  const editedBody = `${noIdBody}${concurrentTaskBody}`;
  const pendingHistory = await vault.read(history);
  const restarted = await openHistoryFixture(t, {
    markdown: controls.markdown, historyMarkdown: pendingHistory, taskMarkdown: editedBody,
  });
  restarted.note.stat.mtime++;
  restarted.note.stat.size = editedBody.length;
  const blocked = await restarted.props().onMoveToHistory(selection);
  assert.equal(blocked.moved, 0);
  assert.ok(blocked.failures[0].message.includes(renameTaskCase.oldPath));
  assert.ok(blocked.failures[0].message.includes(archiveTaskCase.taskPath));
  assert.match(blocked.failures[0].message, /Замените.*ссылку/u);
  assert.deepEqual(await restarted.props().onMoveToHistory(), blocked);
  assert.equal(restarted.controls.markdown, controls.markdown);
  assert.equal(await restarted.vault.read(restarted.history), pendingHistory);
  await restarted.vault.process(restarted.history, (markdown) => markdown.replace(renameTaskCase.oldPath, archiveTaskCase.taskPath));
  const restored = await restarted.props().onMoveToHistory(selection);
  assert.equal(restored.moved, 1, JSON.stringify(restored.failures));
  assert.equal(await restarted.vault.read(restarted.history), `${concurrentEdit}${historyTransferCase.historyWithRecordedMarkdown}`);
  assert.equal(await restarted.vault.read(restarted.note), editedBody);
  await restarted.props().onOpenStatistics();
  assert.match(restarted.mounts.at(-1).markup, statistics.all);
});

test("открытая статистика подхватывает только что появившуюся цель ссылки истории", async (t) => {
  const { pendingPath, day } = historyTransferCase;
  const historyMarkdown = `${historyTransferCase.history}- [x] [[${pendingPath}]]\n`;
  const { props, vault, emitCreate } = await openHistoryFixture(t, { historyMarkdown });
  const pending = () => props().state.document.historyGroups.flatMap(({tasks}) => tasks).at(-1);
  assert.equal(pending().completedAt, undefined);
  await props().onOpenStatistics();
  const file = await vault.create(pendingPath, historyTransferCase.taskBody);
  await emitCreate(file);
  assert.equal(pending().completedAt, day);
});

test("короткая ссылка пересчитывается после готовности индекса новой заметки", async (t) => {
  const { pendingPath, pendingShortName, day } = historyTransferCase;
  const historyMarkdown = `${historyTransferCase.history}- [x] [[${pendingShortName}]]\n`;
  const { props, vault, emitCreate, emitIndexed } = await openHistoryFixture(t, { historyMarkdown });
  const pending = () => props().state.document.historyGroups.flatMap(({tasks}) => tasks).at(-1);
  await props().onOpenStatistics();
  const file = await vault.create(pendingPath, historyTransferCase.taskBody);
  await emitCreate(file);
  assert.equal(pending().completedAt, undefined);
  await emitIndexed(pendingShortName, file);
  assert.equal(pending().completedAt, day);
});

test("пакетный перенос читает заметки и разрешает ссылки линейно", async (t) => {
  for (const count of [80, 160, 320, 640]) {
    const { controls, props, vault, emitModify } = await openHistoryFixture(t);
    const folder = archiveTaskCase.folder;
    const entries = Array.from({length: count}, (_, index) => {
      const path = `${folder}/Пакет ${index}.md`;
      return { path, body: historyTransferCase.taskBody.replace("tsk_example", `tsk_batch_${index}`) };
    });
    for (const { path, body } of entries) await vault.create(path, body);
    controls.markdown = `${historyTransferCase.after}${entries.map(({path}) => `- [x] [[${path}]]\n`).join("")}`;
    await emitModify();
    let taskReads = 0;
    let resolutions = 0;
    controls.onRead = ({path}) => { if (path.startsWith(folder)) taskReads++; };
    controls.onResolveLink = () => { resolutions++; };
    const started = performance.now();
    assert.equal((await props().onMoveToHistory()).moved, count);
    t.diagnostic(`${count}: чтения ${taskReads}, разрешения ${resolutions}, ${Math.round(performance.now()-started)} мс`);
    assert.ok(taskReads <= count * 5, `${count}: ${taskReads}`);
    assert.ok(resolutions <= count * 12, `${count}: ${resolutions}`);
  }
});

test("пакет из входящих ограничивает разрешение ссылок при архивации каждой заметки", async (t) => {
  const folder = renameTaskCase.oldPath.slice(0, renameTaskCase.oldPath.lastIndexOf("/"));
  for (const count of [80, 160, 320, 640]) {
    const { controls, props, vault, history, emitModify, renames } = await openHistoryFixture(t);
    controls.updateLinksAfterRename = count <= 160;
    const entries = Array.from({length: count}, (_, index) => {
      const path = `${folder}/Входящая ${String(index).padStart(3, "0")}.md`;
      return { path, body: historyTransferCase.taskBody.replace("tsk_example", `tsk_inbox_${index}`) };
    });
    for (const { path, body } of entries) await vault.create(path, body);
    controls.markdown = `${historyTransferCase.after}${entries.map(({path}) => `- [x] [[${path}]]\n`).join("")}`;
    await emitModify();
    let taskReads = 0;
    let resolutions = 0;
    controls.onRead = ({path}) => { if (path.startsWith(folder) || path.startsWith(archiveTaskCase.folder)) taskReads++; };
    controls.onResolveLink = () => { resolutions++; };
    const started = performance.now();
    const result = await props().onMoveToHistory();
    assert.equal(result.moved, count, JSON.stringify(result.failures));
    assert.equal(controls.markdown, historyTransferCase.after);
    assert.equal(renames.length, count);
    const saved = await vault.read(history);
    assert.ok(renames.every((path) => path.startsWith(archiveTaskCase.folder) && saved.includes(`[[${path}]]`)));
    t.diagnostic(`${count}: чтения ${taskReads}, разрешения ${resolutions}, ${Math.round(performance.now()-started)} мс`);
    assert.ok(taskReads <= count * 8, `${count}: ${taskReads}`);
    assert.ok(resolutions <= count * 18, `${count}: ${resolutions}`);
  }
});

test("пакет с разными месяцами и днями дописывает задачи в исходные разделы, повтор обходится без дубля", async (t) => {
  const { controls, props, vault, history, emitModify } = await openHistoryFixture(t);
  const dates = ["2026-11-01", "2026-12-01", "2026-11-02", "2026-11-01", "2026-12-01"];
  const entries = dates.map((date, index) => ({
    date, path: `${archiveTaskCase.folder}/Раздел ${index}.md`,
    body: historyTransferCase.taskBody.replace("tsk_example", `tsk_sections_${index}`).replace(historyTransferCase.day, date),
  }));
  for (const { path, body } of entries) await vault.create(path, body);
  controls.markdown = `${historyTransferCase.after}${entries.map(({path}) => `- [x] [[${path}]]\n`).join("")}`;
  await emitModify();
  let attempts = 0;
  controls.beforeProcess = () => {
    if (++attempts === entries.length) throw new Error(historyTransferCase.beforeFailure);
  };
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, entries.length - 1, JSON.stringify(result.failures));
  const saved = await vault.read(history);
  controls.beforeProcess = undefined;
  assert.equal((await props().onMoveToHistory()).moved, 1);
  assert.equal(await vault.read(history), saved);
  const rows = props().state.document.historyGroups.flatMap(({tasks}) => tasks);
  for (const { date, path } of entries) {
    const [task, duplicate] = rows.filter(({ notePath }) => notePath === path);
    assert.equal(task?.completedAt, date, path);
    assert.equal(task.isCompletionRecorded, true, path);
    assert.equal(duplicate, undefined, path);
  }
});

test("внешнее изменение истории сбрасывает сохранённое место вставки в пакете", async (t) => {
  const { controls, props, vault, history, emitModify } = await openHistoryFixture(t);
  const paths = ["Проверена", "Остаётся"].map((title) => `${archiveTaskCase.folder}/${title}.md`);
  for (const [index, path] of paths.entries())
    await vault.create(path, historyTransferCase.taskBody.replace("tsk_example", `tsk_changed_${index}`));
  const [first, second] = paths;
  const secondRow = `- [x] [[${second}]]\n`;
  controls.markdown = `${historyTransferCase.after}- [x] [[${first}]]\n${secondRow}`;
  await emitModify();
  controls.afterSourceWrite = async () => {
    controls.afterSourceWrite = undefined;
    const openCodeBlock = "\n```\n";
    await vault.process(history, (markdown) => `${markdown}${openCodeBlock}`);
  };
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 1);
  assert.equal(result.failures.length, 1);
  assert.equal(controls.markdown, `${historyTransferCase.after}${secondRow}`);
  const saved = await vault.read(history);
  assert.ok(saved.includes(`[[${first}]]`) && !saved.includes(`[[${second}]]`));
});

test("перенос без ID использует имеющийся архивный адрес, который разрешился после перемещения", async (t) => {
  const { working, historyWithMarkdown, noIdBody } = historyTransferCase;
  const { props, history, vault } = await openHistoryFixture(t, {
    isArchived: false, markdown: working, historyMarkdown: historyWithMarkdown, taskMarkdown: noIdBody,
  });
  const result = await props().onMoveToHistory();
  assert.equal(result.moved, 1, JSON.stringify(result.failures));
  assert.equal(await vault.read(history), historyTransferCase.historyWithRecordedMarkdown);
});

test("пакет сохраняет строку при смене ID или связанного файла между задачами", async (t) => {
  for (const { change, isArchived } of [
    { change: "id", isArchived: true }, { change: "file", isArchived: true },
    { change: "id", isArchived: false }, { change: "file", isArchived: false },
  ]) {
    const { before, working, after, secondShortRow, secondShortName, replacementId, replacementArchivePath } = historyTransferCase;
    const firstPath = isArchived ? archiveTaskCase.taskPath : completionArchiveCase.completedPath;
    const { controls, props, history, vault, secondNote, replacementNote, emitIndexed } = await openHistoryFixture(t, {
      isArchived, markdown: `${isArchived ? before : working}${secondShortRow}`,
      secondTaskNotePath: completionArchiveCase.secondArchivedPath,
      replacementNotePath: replacementArchivePath,
    });
    controls.afterSourceWrite = async () => {
      if (!isArchived && controls.markdown.includes(firstPath)) return;
      controls.afterSourceWrite = undefined;
      if (change === "id") {
        controls.secondTaskMarkdown = controls.secondTaskMarkdown.replace(/id: \S+/, `id: ${replacementId}`);
        secondNote.stat.mtime++;
        secondNote.stat.size = controls.secondTaskMarkdown.length;
      } else {
        controls.secondLinkDestination = replacementNote;
        await emitIndexed(secondShortName, replacementNote);
      }
    };
    const result = await props().onMoveToHistory();
    assert.equal(result.moved, 1, JSON.stringify(result.failures));
    assert.equal(result.failures.length, 1);
    assert.equal(controls.markdown, `${after}${secondShortRow}`);
    const saved = await vault.read(history);
    assert.ok(saved.includes(firstPath));
    assert.ok(!saved.includes(secondNote.path) && !saved.includes(replacementNote.path));
  }
});

test("массовый перенос включает скрытые задачи, повтор после частичного переноса добавляет месяц и группу без даты", async (t) => {
  const { props, controls, vault, history, mounts } = await openHistoryFixture(t, {
    markdown: `${historyTransferCase.before}${historyTransferCase.secondRow}`,
    settings: { data: { showCompleted: false } },
  });
  assert.match(mounts.at(-1).markup, historyTransferCase.confirm);
  assert.doesNotMatch(mounts.at(-1).markup, completionFeedback.checked);
  controls.beforeProcessHistory = () => {
    controls.beforeProcessHistory = undefined;
    throw new Error(historyTransferCase.beforeFailure);
  };
  const first = await props().onMoveToHistory();
  assert.equal(first.moved, 1);
  assert.equal(first.failures.length, 1);
  assert.equal(controls.markdown, historyTransferCase.before);
  const repeated = await props().onMoveToHistory();
  assert.equal(repeated.moved, 1);
  assert.equal(repeated.failures.length, 0);
  assert.equal(controls.markdown, historyTransferCase.after);
  const saved = await vault.read(history);
  assert.ok(saved.includes(historyTransferCase.month));
  assert.ok(saved.includes(historyTransferCase.noDate));
});

test("оба графика сохраняют показатели до записи, при дубле и после удаления текущей строки", async (t) => {
  const { before, withPeriod, statistics } = historyTransferCase;
  for (const [properties, caption, expectedBars] of [
    [statistics.rangedProperties, statistics.ranged, 1],
    [statistics.noPeriodProperties, statistics.all, 2],
  ]) {
    const { props, controls, activeLeaf, mounts } = await openHistoryFixture(t, { markdown: withPeriod(before, properties) });
    const checkCharts = async () => {
      await props().onOpenStatistics();
      const { markup } = mounts.at(-1);
      assert.match(markup, caption);
      assert.equal([...markup.matchAll(statistics.projectBar)].length, expectedBars);
      await activeLeaf.goBack();
    };
    await checkCharts();
    controls.beforeProcess = () => { throw new Error(historyTransferCase.beforeFailure); };
    assert.equal((await props().onMoveToHistory()).moved, 0);
    await checkCharts();
    controls.beforeProcess = undefined;
    assert.equal((await props().onMoveToHistory()).moved, 1);
    await checkCharts();
  }
});

test("галочки защищены от дубликатов, внешних правок и смены ID", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, notices, writes, note, ribbonClick, emitModify } = fixture;
  const first = completionCases[0];
  controls.markdown = first.unchecked;
  controls.updateLinksAfterRename = false;
  await ribbonClick();

  controls.beforeProcess = () => appendExternalListEdit(controls);
  await completeFirstTask(mounts);
  assert.equal(controls.markdown, `${first.unchecked}${externalListEdit}`);
  assert.match(notices.at(-1), completionFeedback.conflict);
  assert.equal(note.path, renameTaskCase.oldPath);
  assert.equal(controls.taskMarkdown, taskNoteMarkdown);
  controls.beforeProcess = undefined;

  for (const [markdown, message] of [[ambiguousCompletion, completionFeedback.ambiguous], [duplicatedCompletion, completionFeedback.duplicate]]) {
    controls.markdown = markdown;
    await emitModify();
    await completeFirstTask(mounts);
    assert.equal(controls.markdown, markdown);
    assert.match(notices.at(-1), message);
  }

  controls.markdown = first.unchecked;
  await emitModify();
  controls.taskMarkdown = differentTaskNoteMarkdown;
  await completeFirstTask(mounts);
  assert.equal(controls.markdown, first.unchecked);
  assert.match(notices.at(-1), completionFeedback.taskChanged);
  assert.deepEqual(writes, []);
  await fixture.activeLeaf.view.onClose();
});

async function openTasksFixture(t, markdown, options) {
  const fixture = await createCurrentTasksFixture(options);
  const { controls, ribbonClick } = fixture;
  controls.markdown = markdown;
  await ribbonClick();
  t.after(() => fixture.activeLeaf.view.onClose());
  return fixture;
}

test("копирование использует полный путь с расширением и проверяет ссылку", async (t) => {
  const { mounts, controls, notices, writes } = await openTasksFixture(t, transferWithShortLink);
  const { onCopyTaskPath, state: { document: { groups } } } = mounts.at(-1).element.props;
  const [task] = groups[0].tasks;
  const { clipboard, copied } = createClipboardFixture();
  await onCopyTaskPath(task, clipboard);
  assert.deepEqual(copied, [notePathCopy.absolute]);
  assert.match(notices.at(-1), notePathCopy.copied);
  controls.shortLinkDestination = null;
  await onCopyTaskPath(task, clipboard);
  assert.deepEqual(copied, [notePathCopy.absolute]);
  assert.match(notices.at(-1), notePathCopy.inaccessible);
  assert.deepEqual(writes, []);
});

test("копирование рядом с псевдонимом проекта использует путь его главной заметки", async (t) => {
  const { mounts, controls, notices } = await openTasksFixture(t, disbandTodayCase.before);
  const { markup, element: { props: { onCopyTaskPath, state: { document: { groups } } } } } = mounts.at(-1);
  assert.match(markup, disbandTodayCase.copiedProjectAction);
  const [, project] = groups;
  const { clipboard, copied } = createClipboardFixture();
  await onCopyTaskPath(project, clipboard);
  assert.deepEqual(copied, [disbandTodayCase.copiedProjectPath]);
  controls.projectLinkDestination = null;
  await onCopyTaskPath(project, clipboard);
  assert.deepEqual(copied, [disbandTodayCase.copiedProjectPath]);
  assert.match(notices.at(-1), notePathCopy.inaccessible);
});

async function openDisbandFixture(t) {
  const fixture = await createCurrentTasksFixture({
    taskNotePath: archiveTaskCase.taskPath,
    secondTaskNotePath: taskFileMove.workPath,
  });
  const { controls, ribbonClick } = fixture;
  controls.markdown = disbandTodayCase.before;
  controls.taskMarkdown = completionDateDisplay.noteWithDate;
  await ribbonClick();
  t.after(() => fixture.activeLeaf.view.onClose());
  return fixture;
}

test("расформирование «В работе» сохраняет порядок по проектам и архивную заметку", async (t) => {
  const { controls, mounts, note, secondNote, renames, writes } = await openDisbandFixture(t);
  const { markup, element: { props: { onDisbandToday } } } = mounts.at(-1);
  assert.match(markup, disbandTodayCase.todayAction);
  assert.deepEqual(writes, []);
  const result = await onDisbandToday();
  assert.equal(result.ok, true);
  assert.equal(controls.markdown, disbandTodayCase.after);
  assert.deepEqual(renames, [disbandTodayCase.returnBlogPath, taskFileMove.inboxPath]);
  assert.equal(note.path, archiveTaskCase.taskPath);
  assert.equal(secondNote.path, taskFileMove.inboxPath);
  const { state: { document: { groups: [today, project] } } } = mounts.at(-1).element.props;
  assert.equal(today.tasks.length, 0);
  const [completed] = project.tasks;
  assert.equal(completed.title, disbandTodayCase.archivedTitle);
  assert.equal(completed.completed, true);
  assert.equal(completed.completedAt, completionDateDisplay.expectedDate);
});

test("расформирование сохраняет переносы строк, когда «В работе» в конце и автообновление ссылок отключено", async (t) => {
  const { controls, mounts, emitModify } = await openDisbandFixture(t);
  const { before, after } = disbandTodayCase;
  const separator = "\r\n";
  const lines = before.split(separator);
  const todayHeading = lines.indexOf("## В работе");
  const projectHeading = lines.findIndex((line, index) => index > todayHeading && line.startsWith("## "));
  controls.markdown = [
    ...lines.slice(0, todayHeading), ...lines.slice(projectHeading), ...lines.slice(todayHeading, projectHeading),
  ].join(separator);
  controls.updateLinksAfterRename = false;
  await emitModify();
  const { onDisbandToday } = mounts.at(-1).element.props;
  assert.equal((await onDisbandToday()).ok, true);
  const expected = after.split(separator).filter((line) => line !== "## В работе");
  expected.push("## В работе");
  assert.equal(controls.markdown, expected.join(separator));
});

test("расформирование проверяет занятый путь до первого переноса", async (t) => {
  const { controls, mounts, renames, writes, activeLeaf: { app: { vault } } } = await openDisbandFixture(t);
  await vault.create(taskFileMove.inboxPath, taskNoteMarkdown);
  const { onDisbandToday } = mounts.at(-1).element.props;
  const result = await onDisbandToday();
  assert.equal(result.ok, false);
  assert.match(result.message, taskFileMove.occupied);
  assert.equal(controls.markdown, disbandTodayCase.before);
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, []);
});

test("расформирование возвращает перемещённые файлы после отказа записи списка", async (t) => {
  const { controls, mounts, renames, secondNote, writes } = await openDisbandFixture(t);
  controls.beforeProcess = () => { throw new Error(taskFileMove.writeFailure); };
  const { onDisbandToday } = mounts.at(-1).element.props;
  const result = await onDisbandToday();
  assert.equal(result.ok, false);
  assert.equal(secondNote.path, taskFileMove.workPath);
  assert.deepEqual(renames, [
    disbandTodayCase.returnBlogPath, taskFileMove.inboxPath, taskFileMove.workPath, disbandTodayCase.originalBlogPath,
  ]);
  assert.equal(controls.markdown, disbandTodayCase.before);
  assert.deepEqual(writes, []);
});

test("копирование пути отклоняет ссылку задачи на вложение", async (t) => {
  const { controls, emitModify, mounts, notices, taskAttachment, writes } = await openTasksFixture(t, transferWithShortLink);
  const { clipboard, copied } = createClipboardFixture();
  controls.shortLinkDestination = taskAttachment;
  await emitModify();
  const { onCopyTaskPath, state: { document: { groups } } } = mounts.at(-1).element.props;
  const [task] = groups[0].tasks;
  assert.equal(task.notePath, notePathCopy.attachment);
  await onCopyTaskPath(task, clipboard);
  assert.deepEqual(copied, []);
  assert.match(notices.at(-1), notePathCopy.unsupported);
  assert.deepEqual(writes, []);
});

test("дублирование создаёт пустой файл с новым ID в исходном проекте и списке", async (t) => {
  const { today, todaySaved, todayCopyPath, todayFromWorkPath, todayFromWork, todayFromWorkSaved, project, projectSaved, projectCopyPath, title } = duplicateCases;
  for (const [initial, saved, taskNotePath, copyPath] of [
    [today, todaySaved, renameTaskCase.oldPath, todayCopyPath],
    [todayFromWork, todayFromWorkSaved, todayFromWorkPath, todayCopyPath],
    [project, projectSaved, archiveTaskCase.taskPath, projectCopyPath],
  ]) {
    const { controls, createdNotes, mounts, writes, note, renames, activeLeaf } = await openTasksFixture(t, initial, { taskNotePath });
    controls.taskMarkdown = renameTaskCase.body;
    const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
    const original = groups.flatMap(({ tasks }) => tasks).find(({ notePath }) => notePath === taskNotePath);
    const result = await onDuplicateTask({ task: original, title });
    assert.equal(result?.taskPath, copyPath, result?.message);
    assert.deepEqual([...createdNotes.keys()], [copyPath]);
    const { markdown } = createdNotes.get(copyPath);
    assert.match(markdown, /^---\nid: tsk_[a-f\d]{32}\n---\n$/u);
    assert.ok(!markdown.includes(original.id));
    assert.equal(note.path, taskNotePath);
    assert.equal(await activeLeaf.app.vault.read(note), renameTaskCase.body);
    assert.deepEqual(renames, []);
    assert.deepEqual(writes, [saved]);
  }
});

test("дублирование отклоняет занятое имя и повторяет запись уже созданной копии", async (t) => {
  const { today, title, todayCopyPath: notePath, todaySaved, occupiedMessage } = duplicateCases;
  const { mounts, controls, createdNotes, writes } = await openTasksFixture(t, today);
  const duplicate = (draft = title) => {
    const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
    return onDuplicateTask({ task: groups[0].tasks[0], title: draft });
  };
  const [original] = mounts.at(-1).element.props.state.document.groups[0].tasks;
  assert.match((await duplicate(original.title))?.message, occupiedMessage);
  controls.unindexedPaths = [notePath];
  assert.match((await duplicate())?.message, occupiedMessage);
  assert.equal(createdNotes.size, 0);
  controls.unindexedPaths = [];
  controls.beforeProcess = () => appendExternalListEdit(controls);
  assert.equal((await duplicate())?.ok, false);
  assert.deepEqual([...createdNotes.keys()], [notePath]);
  const copy = createdNotes.get(notePath);
  assert.deepEqual(writes, []);
  controls.beforeProcess = undefined;
  assert.equal((await duplicate())?.taskPath, notePath);
  assert.equal(createdNotes.get(notePath), copy);
  assert.deepEqual(writes, [`${todaySaved}${externalListEdit}`]);
});

test("повтор дублирования отклоняет другую одноимённую задачу и сохраняет квитанцию", async (t) => {
  const { today, todayWithConflict, todaySaved, todayCopyPath, projectCopyPath, title, occupiedMessage } = duplicateCases;
  const { activeLeaf, controls, createdNotes, emitModify, mounts, writes } = await openTasksFixture(t, today);
  const { app: { vault } } = activeLeaf;
  const duplicate = () => {
    const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
    return onDuplicateTask({ task: groups[0].tasks[0], title });
  };
  controls.beforeProcess = () => { throw new Error(taskFileMove.writeFailure); };
  const first = await duplicate();
  assert.equal(first.ok, false);
  assert.equal(first.pending?.path, todayCopyPath);
  const copy = createdNotes.get(todayCopyPath);
  const { markdown: copyMarkdown } = copy;
  controls.beforeProcess = undefined;

  const conflictingNote = await vault.create(projectCopyPath, differentTaskNoteMarkdown);
  controls.markdown = todayWithConflict;
  await emitModify();
  const blocked = await duplicate();
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, occupiedMessage);
  assert.deepEqual(blocked.pending, first.pending);
  assert.equal(controls.markdown, todayWithConflict);
  assert.equal(await vault.read(conflictingNote), differentTaskNoteMarkdown);
  assert.equal(createdNotes.get(todayCopyPath), copy);
  assert.deepEqual(writes, []);

  await vault.process(conflictingNote, () => copyMarkdown);
  await emitModify(conflictingNote);
  const sameId = await duplicate();
  assert.equal(sameId.ok, false);
  assert.match(sameId.message, occupiedMessage);
  assert.deepEqual(sameId.pending, first.pending);
  assert.equal(controls.markdown, todayWithConflict);
  assert.deepEqual(writes, []);

  controls.markdown = today;
  await emitModify();
  const repeated = await duplicate();
  assert.equal(repeated.taskPath, todayCopyPath);
  assert.equal(createdNotes.get(todayCopyPath), copy);
  assert.equal(await vault.read(copy.file), copyMarkdown);
  assert.deepEqual(writes, [todaySaved]);
});

test("повтор дублирования оставляет уже записанную строку собственной копии", async (t) => {
  const { today, todaySaved, todayCopyPath, title } = duplicateCases;
  const { controls, createdNotes, emitModify, mounts, writes } = await openTasksFixture(t, today);
  const duplicate = () => {
    const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
    return onDuplicateTask({ task: groups[0].tasks[0], title });
  };
  controls.beforeProcess = () => { throw new Error(taskFileMove.writeFailure); };
  const first = await duplicate();
  assert.equal(first.pending?.path, todayCopyPath);
  const copy = createdNotes.get(todayCopyPath);
  controls.beforeProcess = undefined;
  controls.markdown = todaySaved;
  await emitModify();

  const result = await duplicate();
  assert.equal(result.taskPath, todayCopyPath, result.message);
  assert.equal(createdNotes.get(todayCopyPath), copy);
  assert.equal(controls.markdown, todaySaved);
  assert.deepEqual(writes, []);
});

test("дублирование проверяет файловую коллизию только в папке назначения", async (t) => {
  const { today, project, todayCopyPath, projectCopyPath, title, occupiedMessage } = duplicateCases;
  for (const [markdown, taskNotePath, copyPath, otherPath] of [
    [today, renameTaskCase.oldPath, todayCopyPath, projectCopyPath],
    [project, archiveTaskCase.taskPath, projectCopyPath, todayCopyPath],
  ]) {
    const { mounts, createdNotes, controls } = await openTasksFixture(t, markdown, { taskNotePath });
    const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
    const task = groups.flatMap(({tasks}) => tasks).find(({notePath}) => notePath === taskNotePath);
    const duplicate = () => onDuplicateTask({ task, title });
    controls.unindexedPaths = [copyPath];
    assert.match((await duplicate()).message, occupiedMessage);
    assert.equal(createdNotes.size, 0);
    controls.unindexedPaths = [otherPath];
    const result = await duplicate();
    assert.equal(result.taskPath, copyPath, result.message);
    assert.deepEqual([...createdNotes.keys()], [copyPath]);
  }
});

test("дублирование сохраняет список, если папка work отсутствует или карточка принадлежит другому проекту", async (t) => {
  const { today, wrongProject, title } = duplicateCases;
  for (const [markdown, message] of [
    [today, taskFileMove.missingFolder],
    [wrongProject, /карточку проекта/u],
  ]) {
    const { controls, mounts, createdNotes, writes } = await openTasksFixture(t, markdown);
    if (markdown === today) controls.workAvailable = false;
    const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
    const task = groups.flatMap(({ tasks }) => tasks).find(({ notePath }) => notePath === renameTaskCase.oldPath);
    const result = await onDuplicateTask({ task, title });
    assert.equal(result.ok, false);
    assert.match(result.message, message);
    assert.equal(createdNotes.size, 0);
    assert.deepEqual(writes, []);
  }
});

test("дублирование отменяет запись, если исходная ссылка перестала вести к выбранной заметке", async (t) => {
  const { controls, mounts, createdNotes, writes } = await openTasksFixture(t, transferWithShortLink);
  const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
  controls.beforeReadSource = () => { controls.shortLinkDestination = null; };
  assert.equal((await onDuplicateTask({ task: groups[0].tasks[0], title: duplicateCases.title }))?.ok, false);
  assert.equal(createdNotes.size, 0);
  assert.deepEqual(writes, []);
});

test("дублирование отменяет создание после изменения ID исходной задачи", async (t) => {
  const { today } = duplicateCases;
  const { controls, mounts, note, createdNotes, writes } = await openTasksFixture(t, today);
  const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
  controls.beforeReadSource = () => {
    note.stat.mtime++;
    controls.taskMarkdown = differentTaskNoteMarkdown;
  };

  assert.equal((await onDuplicateTask({ task: groups[0].tasks[0], title: duplicateCases.title }))?.ok, false);
  assert.equal(createdNotes.size, 0);
  assert.deepEqual(writes, []);
});

test("дублирование прекращает запись после смены ID и повторно использует файл", async (t) => {
  const { today, todaySaved, todayCopyPath: notePath, title } = duplicateCases;
  const { controls, emitModify, mounts, note, createdNotes, writes } = await openTasksFixture(t, today);
  const duplicate = () => {
    const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
    return onDuplicateTask({ task: groups[0].tasks[0], title });
  };
  controls.beforeProcess = () => {
    note.stat.mtime++;
    controls.taskMarkdown = differentTaskNoteMarkdown;
  };

  assert.equal((await duplicate())?.ok, false);
  assert.deepEqual([...createdNotes.keys()], [notePath]);
  assert.deepEqual(writes, []);
  const copy = createdNotes.get(notePath);

  controls.beforeProcess = undefined;
  controls.taskMarkdown = taskNoteMarkdown;
  note.stat.mtime++;
  await emitModify();
  assert.equal((await duplicate())?.taskPath, notePath);
  assert.equal(createdNotes.get(notePath), copy);
  assert.deepEqual(writes, [todaySaved]);
});

test("дублирование не создаёт файл после изменения списка во время проверки имени", async (t) => {
  const { today, todayCopyPath: notePath, title } = duplicateCases;
  const { controls, mounts, createdNotes, writes } = await openTasksFixture(t, today);
  const { onDuplicateTask, state: { document: { groups } } } = mounts.at(-1).element.props;
  controls.beforeCheckPath = (path) => {
    if (path === notePath) appendExternalListEdit(controls);
  };

  assert.equal((await onDuplicateTask({ task: groups[0].tasks[0], title }))?.ok, false);
  assert.equal(controls.markdown, `${today}${externalListEdit}`);
  assert.equal(createdNotes.size, 0);
  assert.deepEqual(writes, []);
});

test("выбор периода пишет только две даты, а очистка оставляет задачи редактируемыми", async (t) => {
  const { initial, next, saved, crossYear, crossYearSaved, crossYearLabel, empty, checked } = periodChange;
  const { controls, mounts, writes } = await openTasksFixture(t, initial);
  const props = () => mounts.at(-1).element.props;
  assert.equal((await props().onChangePeriod(next)).ok, true);
  assert.equal(controls.markdown, saved);
  assert.deepEqual({ ...props().state.document.period }, next);
  assert.equal((await props().onChangePeriod(crossYear)).ok, true);
  assert.equal(controls.markdown, crossYearSaved);
  assert.match(mounts.at(-1).markup, crossYearLabel);
  assert.equal((await props().onChangePeriod(undefined)).ok, true);
  assert.equal(controls.markdown, empty);
  assert.equal(props().state.document.period, undefined);
  assert.equal(props().state.document.diagnostics.length, 0);
  await completeFirstTask(mounts);
  assert.equal(controls.markdown, checked);
  assert.deepEqual(writes, [saved, crossYearSaved, empty, checked]);
});

test("выбор периода сохраняет внешнюю правку и отклоняет ошибочные даты", async (t) => {
  const { initial, next, invalid, reversed } = periodChange;
  const { controls, emitModify, mounts, writes } = await openTasksFixture(t, initial);
  const props = () => mounts.at(-1).element.props;
  const original = props().state.document;
  const change = (period, expectedSource) => props().onChangePeriod(period, expectedSource);
  assert.equal((await change(invalid)).ok, false);
  assert.equal((await change(reversed)).ok, false);
  assert.equal(controls.markdown, initial);
  controls.beforeProcess = () => appendExternalListEdit(controls);
  assert.equal((await change(next)).ok, false);
  assert.equal(controls.markdown, `${initial}${externalListEdit}`);
  controls.beforeProcess = undefined;
  await emitModify();
  assert.equal((await change(next, original)).ok, false);
  assert.equal(controls.markdown, `${initial}${externalListEdit}`);
  assert.deepEqual(writes, []);
});

test("календарь не меняет старую шапку, вложенные или повторяющиеся свойства", async (t) => {
  for (const markdown of readOnlyPeriodCases) {
    const { mounts, writes } = await openTasksFixture(t, markdown);
    assert.equal(mounts.at(-1).element.props.onChangePeriod, undefined);
    assert.deepEqual(writes, []);
  }
});

test("календарь сохраняет соседнее многострочное свойство с вложенным разделителем", async (t) => {
  const { initial, saved } = periodWithYamlBlock;
  const { controls, mounts, writes } = await openTasksFixture(t, initial);
  const { onChangePeriod } = mounts.at(-1).element.props;
  assert.equal(typeof onChangePeriod, "function");
  assert.equal((await onChangePeriod(periodChange.next)).ok, true);
  assert.equal(controls.markdown, saved);
  assert.deepEqual(writes, [saved]);
});

test("календарь учитывает дубль свойства после вложенного разделителя", async (t) => {
  const { mounts, writes } = await openTasksFixture(t, periodWithYamlBlock.duplicate);
  const { markup, element: { props: { onChangePeriod } } } = mounts.at(-1);
  assert.equal(onChangePeriod, undefined);
  assert.match(markup, moveFeedback.duplicatePeriod);
  assert.deepEqual(writes, []);
});

test("календарь отклоняет незакрытый YAML с вложенным разделителем", async (t) => {
  const { mounts, writes } = await openTasksFixture(t, periodWithYamlBlock.unclosed);
  assert.equal(mounts.at(-1).element.props.onChangePeriod, undefined);
  assert.deepEqual(writes, []);
});

test("заголовок открывает точный источник в новой вкладке", async (t) => {
  const fixture = await openTasksFixture(t, propertyTasks);
  const { controls, emitModify, mounts, leaves, openedNotes, notices, renamedSource, workspace } = fixture;
  const viewLeaf = fixture.activeLeaf;
  t.after(() => workspace.revealLeaf(viewLeaf));

  const firstRender = mounts.at(-1);
  assert.match(firstRender.markup, currentTasksExpected.linkedSourceHeading);
  await firstRender.element.props.onOpenSource();
  assert.equal(openedNotes.at(-1), sourceNotePaths.legacy);
  assert.equal(fixture.activeLeaf, leaves[1]);

  await workspace.revealLeaf(viewLeaf);
  controls.renamedSourceAvailable = true;
  await emitModify(renamedSource);
  const newRender = mounts.at(-1);
  viewLeaf.pinned = true;
  await newRender.element.props.onOpenSource();
  assert.equal(openedNotes.at(-1), sourceNotePaths.renamed);
  assert.equal(fixture.activeLeaf, leaves[2]);

  await workspace.revealLeaf(viewLeaf);
  controls.failNextNoteOpen = true;
  await newRender.element.props.onOpenSource();
  assert.equal(leaves.length, 3);
  assert.equal(notices.at(-1), noteOpenFailed);
});

test("создание добавляет новый файл и строку в конец активных", async (t) => {
  const { mounts, controls, createdNotes, writes } = await openTasksFixture(t, createTaskMarkdown);
  const { title, invalidTitle, duplicateTitle, projectPath, notePath, row, note, action } = createTaskCase;
  const { markup, element } = mounts.at(-1);
  assert.match(markup, action);
  const create = (value) => mounts.at(-1).element.props.onCreateTask({ title: value, projectPath });
  assert.equal(typeof element.props.onCreateTask, "function");
  assert.equal((await create(invalidTitle)).ok, false);
  assert.equal((await create(duplicateTitle)).ok, false);
  assert.equal(createdNotes.size, 0);
  assert.deepEqual(writes, []);

  assert.deepEqual({ ...await create(title) }, { ok: true, taskPath: notePath });
  assert.match(createdNotes.get(notePath).markdown, note);
  const activeGroup = mounts.at(-1).element.props.state.document.groups.find(({ notePath }) => notePath === projectPath);
  assert.equal(activeGroup.tasks[1].title, title);
  assert.equal(activeGroup.tasks[1].completed, false);
  assert.equal(activeGroup.tasks[2].completed, true);
  assert.ok(controls.markdown.includes(row));
  assert.equal(writes.length, 1);
});

test("012 переименование обычной задачи обновляет ссылку при отключённой автоматике Obsidian", async (t) => {
  const { newTitle, newPath } = renameTaskCase;
  const { before } = renameWithoutAliasCases[0];
  const { controls, mounts } = await openTasksFixture(t, before);
  controls.updateLinksAfterRename = false;
  const { onRenameTask, state: { document: { groups } } } = currentProps(mounts);
  const [task] = groups.flatMap(({ tasks }) => tasks);
  const result = await onRenameTask({ task, title: newTitle, sourceMarkdown: before });
  assert.ok(result.ok, result.message);
  assert.equal(currentTask(mounts, newPath)?.title, newTitle);
});

test("переименование сохраняет ID, содержание, положение и отметку задачи", async (t) => {
  const { newTitle, newPath, body, action } = renameTaskCase;
  for (const { before, after } of renameWithoutAliasCases) {
    const { controls, mounts, note, renames, writes } = await openTasksFixture(t, before);
    controls.taskMarkdown = body;
    const { markup, element: { props } } = mounts.at(-1);
    const { onRenameTask, state: { document: { groups } } } = props;
    const [task] = groups.flatMap(({ tasks }) => tasks);
    const { line } = task;
    assert.match(markup, action);
    const result = await onRenameTask({ task, title: newTitle, sourceMarkdown: before });
    assert.deepEqual({ ...result }, { ok: true, taskPath: newPath });
    assert.equal(note.path, newPath);
    assert.deepEqual(renames, [newPath]);
    assert.deepEqual(writes, []);
    assert.equal(controls.markdown, after);
    assert.equal(controls.taskMarkdown, body);
    const [updatedTask] = mounts.at(-1).element.props.state.document.groups.flatMap(({ tasks }) => tasks);
    assert.deepEqual({ line: updatedTask.line, id: updatedTask.id, completed: updatedTask.completed },
      { line, id: taskId, completed: true });
    assert.equal(updatedTask.title, newTitle);
  }
});

test("создание и переименование используют предел после удаления крайних пробелов", async (t) => {
  const { maxTitle, overLimit, message, paddedRename, renamedPath } = taskTitleBoundary;
  const { mounts, createdNotes, note, renames, controls } = await openTasksFixture(t, createTaskMarkdown);
  const props = () => mounts.at(-1).element.props;
  const create = (title) => props().onCreateTask({ title, projectPath: createTaskCase.projectPath });
  assert.match((await create(overLimit)).message, message);
  assert.equal(createdNotes.size, 0);
  const result = await create(`  ${maxTitle}  `);
  assert.equal(result.ok, true);
  assert.equal(result.taskPath, `${createTaskCase.inboxPath}/${maxTitle}.md`);
  const task = props().state.document.groups.flatMap(({ tasks }) => tasks).find(({ notePath }) => notePath === note.path);
  const rename = (title) => props().onRenameTask({ task, title, sourceMarkdown: controls.markdown });
  assert.match((await rename(overLimit)).message, message);
  assert.equal((await rename(paddedRename)).taskPath, renamedPath);
  assert.deepEqual(renames, [renamedPath]);
});

test("переименование обновляет путь и удаляет псевдоним ссылки", async (t) => {
  const { newTitle, newPath } = renameTaskCase;
  const { before, after } = renameWithAlias;
  const { controls, mounts } = await openTasksFixture(t, before);
  const current = () => mounts.at(-1).element.props;
  const shownTask = () => current().state.document.groups.flatMap(({ tasks }) => tasks)[0];
  const task = shownTask();
  const result = await current().onRenameTask({ task, title: newTitle, sourceMarkdown: before });

  assert.equal(result.ok, true);
  assert.equal(task.title, renameTaskCase.oldTitle);
  assert.equal(shownTask().title, newTitle);
  assert.equal(shownTask().notePath, newPath);
  assert.equal(controls.markdown, after);
});

test("чтение задачи с ID показывает имя файла даже при префиксе и псевдониме", async (t) => {
  const { markdown, title } = taskWithTitlePrefix;
  const { mounts } = await openTasksFixture(t, markdown);
  const { groups } = mounts.at(-1).element.props.state.document;
  const [task] = groups.flatMap(({ tasks }) => tasks);
  assert.equal(task.id, taskId);
  assert.equal(task.title, title);
});

test("переименование доступно рядом с недоступной заметкой", async (t) => {
  const { newTitle, newPath } = renameTaskCase;
  const { mounts, note } = await openTasksFixture(t, completionWithOneActiveTask);
  const { onRenameTask, state: { document: { groups, sourceMarkdown } } } = mounts.at(-1).element.props;
  const [task, neighbor] = groups.flatMap(({ tasks }) => tasks);
  assert.equal(neighbor.notePath, undefined);

  const result = await onRenameTask({ task, title: newTitle, sourceMarkdown });
  assert.equal(result.ok, true);
  assert.equal(note.path, newPath);
  const [, updatedNeighbor] = mounts.at(-1).element.props.state.document.groups.flatMap(({ tasks }) => tasks);
  assert.deepEqual(updatedNeighbor, neighbor);
});

test("переименование отклоняет неоднозначную строку исходного списка", async (t) => {
  const { oldPath, newTitle } = renameTaskCase;
  const { mounts, note, controls, renames } = await openTasksFixture(t, ambiguousCompletion);
  const { onRenameTask, state: { document: { groups, sourceMarkdown } } } = mounts.at(-1).element.props;
  const [task] = groups.flatMap(({ tasks }) => tasks);
  const result = await onRenameTask({ task, title: newTitle, sourceMarkdown });

  assert.equal(result.ok, false);
  assert.match(result.message, completionFeedback.ambiguous);
  assert.equal(note.path, oldPath);
  assert.equal(controls.markdown, sourceMarkdown);
  assert.deepEqual(renames, []);
});

test("переименование оставляет файл при занятом пути, недопустимом имени и сбое", async (t) => {
  const { oldPath, newPath, newTitle, invalidTitle, caseOnlyTitle, invalid, occupied, unsupportedCase, failed } = renameTaskCase;
  const { unchecked } = completionCases[0];
  const { controls, mounts, note, renames } = await openTasksFixture(t, unchecked);
  const { state: { document: { groups } } } = mounts.at(-1).element.props;
  const [task] = groups.flatMap(({ tasks }) => tasks);
  const rename = (title) => mounts.at(-1).element.props.onRenameTask({ task, title, sourceMarkdown: unchecked });
  assert.match((await rename(invalidTitle)).message, invalid);
  assert.match((await rename(caseOnlyTitle)).message, unsupportedCase);
  controls.unindexedPaths = [newPath];
  assert.match((await rename(newTitle)).message, occupied);
  controls.unindexedPaths = [];
  controls.renameFailure = true;
  assert.match((await rename(newTitle)).message, failed);
  assert.equal(note.path, oldPath);
  assert.equal(controls.markdown, unchecked);
  assert.deepEqual(renames, []);
});

test("переименование показывает целые снимки между событиями файла и ссылки", async (t) => {
  const { oldPath, newPath, newTitle } = renameTaskCase;
  const { unchecked } = completionCases[0];
  const { controls, mounts, emitModify } = await openTasksFixture(t, unchecked);
  const current = () => mounts.at(-1).element.props;
  const shownTask = () => current().state.document.groups.flatMap(({ tasks }) => tasks)[0];
  const { onRenameTask } = current();
  const delayedRead = Promise.withResolvers();
  const renamed = Promise.withResolvers();
  const updateLinks = Promise.withResolvers();
  controls.beforeRenameLinks = () => {
    renamed.resolve();
    return updateLinks.promise;
  };

  controls.nextRead = delayedRead.promise;
  await emitModify();
  const pending = onRenameTask({ task: shownTask(), title: newTitle, sourceMarkdown: unchecked });
  await renamed.promise;
  await new Promise(setImmediate);
  const { notePath: duringRename } = shownTask();
  delayedRead.resolve(unchecked);
  await new Promise(setImmediate);
  const { notePath: afterDelayedRead } = shownTask();
  updateLinks.resolve();
  assert.equal((await pending).ok, true);
  assert.equal(duringRename, oldPath);
  assert.equal(afterDelayedRead, oldPath);
  assert.equal(shownTask().notePath, newPath);

  appendExternalListEdit(controls);
  await emitModify();
  assert.equal(current().state.document.sourceMarkdown, controls.markdown);
});

test("переименование после внешней правки требует повторного подтверждения", async (t) => {
  const { oldPath, newPath, newTitle, changed } = renameTaskCase;
  const { unchecked } = completionCases[0];
  const { controls, mounts, note, renames } = await openTasksFixture(t, unchecked);
  const { state: { document: { groups } } } = mounts.at(-1).element.props;
  const [task] = groups.flatMap(({ tasks }) => tasks);
  const rename = (sourceMarkdown) => mounts.at(-1).element.props.onRenameTask({ task, title: newTitle, sourceMarkdown });
  appendExternalListEdit(controls);
  const first = await rename(unchecked);
  assert.match(first.message, changed);
  assert.equal(first.latestSourceMarkdown, controls.markdown);
  assert.equal(note.path, oldPath);
  assert.deepEqual(renames, []);
  const next = await rename(first.latestSourceMarkdown);
  assert.deepEqual({ ...next }, { ok: true, taskPath: newPath });
  assert.ok(controls.markdown.endsWith(externalListEdit));
});

test("отказ обновления ссылок сообщает об уже переименованном файле", async (t) => {
  const { newPath, newTitle, partial } = renameTaskCase;
  const { unchecked } = completionCases[0];
  const { controls, mounts, note, renames, writes } = await openTasksFixture(t, unchecked);
  const { onRenameTask, state: { document: { groups } } } = mounts.at(-1).element.props;
  const [task] = groups.flatMap(({ tasks }) => tasks);
  controls.renameLinkFailure = true;
  const request = { task, title: newTitle, sourceMarkdown: unchecked };
  const result = await onRenameTask(request);
  assert.match(result.message, partial);
  assert.ok(result.message.includes(newPath));
  assert.equal(note.path, newPath);
  assert.equal(controls.markdown, unchecked);
  const retry = await mounts.at(-1).element.props.onRenameTask(request);
  assert.equal(retry.ok, false);
  assert.deepEqual(renames, [newPath]);
  assert.deepEqual(writes, []);
});

test("012 создаёт отдельные сессии и восстанавливает признак из YAML", async (t) => {
  const { mounts, createdNotes, leaves, ribbonClick, controls } = await openTasksFixture(t, createTaskMarkdown);
  const { request, inbox, row, titleOf } = recurringCreation;
  const result = await currentProps(mounts).onCreateTask(request);
  assert.deepEqual({ ...result }, { ok: true, taskPath: inbox(1) });
  assert.deepEqual([...createdNotes.keys()], [inbox(1), inbox(2), inbox(3)]);
  await leaves.pop().view.onClose();
  await ribbonClick();
  const ids = new Set();
  for (const path of createdNotes.keys()) {
    const task = currentTask(mounts, path);
    assert.equal(task.title, titleOf(path));
    assert.equal(task.isRecurring, true);
    assert.ok(task.id);
    ids.add(task.id);
    assert.ok(controls.markdown.includes(row(path)));
    assert.match(createdNotes.get(path).markdown, /^recurring: true$/mu);
  }
  assert.equal(ids.size, 3);
});

test("012 пропускает занятые имена в обеих папках и создаёт следующий набор", async (t) => {
  const { mounts, activeLeaf, controls } = await openTasksFixture(t, createTaskMarkdown);
  const { vault } = activeLeaf.app;
  const { request, inbox, work, occupiedFile } = recurringCreation;
  await vault.create(work(1), occupiedFile);
  controls.unindexedPaths.push(inbox(2));
  const first = await currentProps(mounts).onCreateTask({ ...request, sessionCount: 2 });
  assert.equal(first.taskPath, inbox(3));
  assert.ok(vault.getFileByPath(inbox(4)));
  assert.equal((await currentProps(mounts).onChangePeriod(undefined)).ok, true);
  const second = await currentProps(mounts).onCreateTask({ ...request, sessionCount: 1 });
  assert.equal(second.taskPath, inbox(5));
  assert.equal(await vault.read(vault.getFileByPath(work(1))), occupiedFile);
});

test("012 лимит применён к базовой подписи, строковый recurring не включает признак", async (t) => {
  const { mounts, activeLeaf, controls, emitModify } = await openTasksFixture(t, createTaskMarkdown);
  const { request, inbox, row, quotedMarker } = recurringCreation;
  const { maxTitle } = taskTitleBoundary;
  const result = await currentProps(mounts).onCreateTask({ ...request, title: maxTitle, sessionCount: 1 });
  assert.equal(result.taskPath, `${createTaskCase.inboxPath}/${maxTitle} (1).md`);
  assert.equal(currentTask(mounts, result.taskPath).title, recurringCreation.titleOf(result.taskPath));
  const markerPath = inbox(1);
  await activeLeaf.app.vault.create(markerPath, quotedMarker);
  const source = controls.markdown;
  const sessionRow = row(result.taskPath);
  controls.markdown = source.replace(sessionRow, `${sessionRow}\n${row(markerPath)}`);
  await emitModify();
  assert.equal(currentTask(mounts, markerPath).isRecurring, undefined);
});

test("012 продолжает пакет после отказа в середине и сохраняет первый файл", async (t) => {
  const { mounts, activeLeaf, createdNotes } = await openTasksFixture(t, createTaskMarkdown);
  const { vault } = activeLeaf.app;
  const { request, inbox, failure } = recurringCreation;
  const copy = vault.adapter.copy.bind(vault.adapter);
  vault.adapter.copy = async (scratch, path) => {
    if (path === inbox(2)) throw new Error(failure);
    return copy(scratch, path);
  };
  const result = await currentProps(mounts).onCreateTask(request);
  assert.equal(result.ok, false);
  assert.equal(result.pending.sessions.notes.length, 1);
  assert.equal(result.pending.sessions.linkedCount, 0);
  const first = createdNotes.get(inbox(1));
  assert.ok(first);
  vault.adapter.copy = copy;
  const retry = await currentProps(mounts).onCreateTask({ ...request, pending: result.pending });
  assert.equal(retry.taskPath, inbox(1));
  assert.deepEqual([...createdNotes.keys()], [inbox(1), inbox(2), inbox(3)]);
  assert.equal(createdNotes.get(inbox(1)), first);
});

test("012 не продолжает набор с конфликтом подготовленного номера в work или подменённым ID", async (t) => {
  for (const isReplacement of [false, true]) {
    const { mounts, activeLeaf, createdNotes, writes } = await openTasksFixture(t, createTaskMarkdown);
    const { vault } = activeLeaf.app;
    const { request, inbox, work, failure, replacement } = recurringCreation;
    const copy = vault.adapter.copy.bind(vault.adapter);
    vault.adapter.copy = async (scratch, path) => {
      if (path === inbox(2)) throw new Error(failure);
      return copy(scratch, path);
    };
    const first = await currentProps(mounts).onCreateTask(request);
    assert.equal(first.pending.sessions.notes.length, 1);
    vault.adapter.copy = copy;
    if (isReplacement) await vault.process(vault.getFileByPath(inbox(1)), () => replacement);
    else await vault.create(work(1), replacement);
    const saved = [...createdNotes.keys()];
    const retry = await currentProps(mounts).onCreateTask({ ...request, pending: first.pending });
    assert.equal(retry.ok, false);
    assert.deepEqual([...createdNotes.keys()], saved);
    assert.equal(writes.length, 0);
    assert.equal(await vault.read(vault.getFileByPath(isReplacement ? inbox(1) : work(1))), replacement);
  }
});

test("012 сохраняет ID скопированной заметки при задержке индекса и продолжает тот же пакет", async (t) => {
  for (const isIndexRejected of [false, true]) {
    const { mounts, activeLeaf, createdNotes } = await openTasksFixture(t, createTaskMarkdown);
    const { vault } = activeLeaf.app;
    const { request, inbox, failure } = recurringCreation;
    const copy = vault.adapter.copy.bind(vault.adapter);
    const rawRead = vault.adapter.read.bind(vault.adapter);
    const getFile = vault.getFileByPath.bind(vault);
    let hiddenPath;
    let preparedPath;
    vault.adapter.copy = async (scratch, path) => {
      await copy(scratch, path);
      preparedPath = scratch;
      hiddenPath = path;
      if (isIndexRejected) throw new Error(failure);
    };
    vault.getFileByPath = (path) => path === hiddenPath ? null : getFile(path);
    vault.adapter.read = (path) => path === hiddenPath ? Promise.resolve(createdNotes.get(path).markdown) : rawRead(path);
    const result = await currentProps(mounts).onCreateTask(request);
    assert.equal(result.ok, false);
    const [first] = result.pending.sessions.notes;
    assert.equal(first.path, inbox(1));
    assert.equal(result.pending.sessions.createdCount, 1);
    assert.equal(await vault.adapter.exists(preparedPath, false), false);
    const whileUnindexed = await currentProps(mounts).onCreateTask({ ...request, pending: result.pending });
    assert.equal(whileUnindexed.ok, false);
    assert.equal(createdNotes.size, 1);
    hiddenPath = undefined;
    vault.adapter.copy = copy;
    const retry = await currentProps(mounts).onCreateTask({ ...request, pending: whileUnindexed.pending });
    assert.equal(retry.taskPath, inbox(1));
    assert.equal(currentTask(mounts, inbox(1)).id, first.id);
    assert.equal(createdNotes.size, 3);
  }
});

test("012 поздняя физическая коллизия сохраняет чужое назначение", async (t) => {
  const { mounts, activeLeaf, createdNotes, writes } = await openTasksFixture(t, createTaskMarkdown);
  const { vault } = activeLeaf.app;
  const { request, inbox, replacement } = recurringCreation;
  const copy = vault.adapter.copy.bind(vault.adapter);
  const create = vault.create.bind(vault);
  let temporary;
  vault.adapter.copy = async (scratch, path) => {
    temporary = scratch;
    await create(path, replacement);
    return copy(scratch, path);
  };
  const result = await currentProps(mounts).onCreateTask(request);
  assert.equal(result.ok, false);
  assert.equal(result.pending, undefined);
  assert.equal(await vault.read(vault.getFileByPath(inbox(1))), replacement);
  assert.equal(createdNotes.size, 1);
  assert.equal(writes.length, 0);
  assert.equal(await vault.adapter.exists(temporary, false), false);
});

test("012 повтор убирает свою временную копию после отказа очистки и сохраняет ID", async (t) => {
  const { mounts, activeLeaf, createdNotes } = await openTasksFixture(t, createTaskMarkdown);
  const { vault } = activeLeaf.app;
  const { request, inbox, failure } = recurringCreation;
  const remove = vault.adapter.remove.bind(vault.adapter);
  let temporary;
  vault.adapter.remove = async (path) => {
    temporary = path;
    throw new Error(failure);
  };
  const result = await currentProps(mounts).onCreateTask(request);
  assert.equal(result.ok, false);
  assert.equal(result.pending.sessions.createdCount, 1);
  const [first] = result.pending.sessions.notes;
  assert.equal(await vault.adapter.exists(temporary, false), true);
  const originalTemp = temporary;
  vault.adapter.remove = remove;
  const retry = await currentProps(mounts).onCreateTask({ ...request, pending: result.pending });
  assert.equal(retry.taskPath, inbox(1));
  assert.equal(await vault.adapter.exists(originalTemp, false), false);
  assert.equal(currentTask(mounts, inbox(1)).id, first.id);
  assert.equal(createdNotes.size, 3);
});

test("012 повтор сохраняет связь квитанции с конкретными строками после частичной записи", async (t) => {
  const { mounts, controls, createdNotes, writes, emitModify } = await openTasksFixture(t, createTaskMarkdown);
  const { request, inbox, row, failure } = recurringCreation;
  controls.afterSourceWrite = () => {
    controls.markdown = controls.markdown.replace(row(inbox(2)), "");
    throw new Error(failure);
  };
  const first = await currentProps(mounts).onCreateTask(request);
  assert.equal(first.ok, false);
  assert.deepEqual(Array.from(first.pending.sessions.linkedPaths), [inbox(1), inbox(3)]);
  controls.afterSourceWrite = undefined;
  controls.markdown = controls.markdown.replace(row(inbox(1)), row(inbox(2)));
  const external = controls.markdown;
  await emitModify();
  const retry = await currentProps(mounts).onCreateTask({ ...request, pending: first.pending });
  assert.equal(retry.ok, false);
  assert.equal(controls.markdown, external);
  assert.equal(writes.length, 1);
  assert.equal(createdNotes.size, 3);
});

test("012 повтор перепроверяет уже записанные строки после проверки временных файлов", async (t) => {
  const { mounts, controls, activeLeaf, writes, createdNotes } = await openTasksFixture(t, createTaskMarkdown);
  const { request, inbox, row, failure } = recurringCreation;
  controls.afterSourceWrite = () => { throw new Error(failure); };
  const { pending } = await currentProps(mounts).onCreateTask(request);
  controls.afterSourceWrite = undefined;
  const { adapter } = activeLeaf.app.vault;
  const exists = adapter.exists.bind(adapter);
  const external = controls.markdown.replace(row(inbox(1)), "");
  adapter.exists = async (path, ...args) => {
    if (path.includes(pending.id)) controls.markdown = external;
    return exists(path, ...args);
  };
  const result = await currentProps(mounts).onCreateTask({ ...request, pending });
  assert.equal(controls.markdown, external);
  assert.equal(result.ok, false);
  assert.equal(result.pending.sessions.linkedCount, 2);
  assert.equal(writes.length, 1);
  assert.equal(createdNotes.size, request.sessionCount);
});

test("012 обнаруживает сохранённый пакет после ошибки списка и повторно не пишет строки", async (t) => {
  const { mounts, controls, writes, createdNotes } = await openTasksFixture(t, createTaskMarkdown);
  const { request, inbox, failure } = recurringCreation;
  controls.afterSourceWrite = () => { throw new Error(failure); };
  const result = await currentProps(mounts).onCreateTask(request);
  assert.equal(result.ok, false);
  assert.equal(result.pending.sessions.notes.length, 3);
  assert.equal(result.pending.sessions.linkedCount, 3);
  controls.afterSourceWrite = undefined;
  const retry = await currentProps(mounts).onCreateTask({ ...request, pending: result.pending });
  assert.equal(retry.taskPath, inbox(1));
  assert.equal(writes.length, 1);
  assert.equal(createdNotes.size, 3);
});

test("012 отклоняет неверное количество и недопустимое название до создания файлов", async (t) => {
  const { mounts, createdNotes, writes } = await openTasksFixture(t, createTaskMarkdown);
  const { request, wrongCounts } = recurringCreation;
  for (const sessionCount of wrongCounts)
    assert.equal((await currentProps(mounts).onCreateTask({ ...request, sessionCount })).ok, false);
  assert.equal((await currentProps(mounts).onCreateTask({ ...request, title: createTaskCase.invalidTitle })).ok, false);
  assert.equal(createdNotes.size, 0);
  assert.equal(writes.length, 0);
});

test("частичный сбой создания допускает добавление того же файла и ID", async (t) => {
  const { mounts, controls, writes, createdNotes } = await openTasksFixture(t, createTaskMarkdown);
  const { title, projectPath, notePath, row } = createTaskCase;
  const create = (pending) => mounts.at(-1).element.props.onCreateTask({ title, projectPath, pending });
  controls.beforeProcess = () => appendExternalListEdit(controls);
  const result = await create();
  assert.equal(result.ok, false);
  assert.equal(result.pending.path, notePath);
  assert.equal(createdNotes.size, 1);
  assert.equal(controls.markdown, `${createTaskMarkdown}${externalListEdit}`);
  const { markdown } = createdNotes.get(notePath);
  assert.deepEqual(writes, []);

  controls.beforeProcess = undefined;
  assert.deepEqual({ ...await create(result.pending) }, { ok: true, taskPath: notePath });
  assert.deepEqual({ ...await create(result.pending) }, { ok: true, taskPath: notePath });
  assert.equal(createdNotes.get(notePath).markdown, markdown);
  assert.equal(writes.length, 1);
  assert.equal(controls.markdown.split(row).length, 2);
});

test("создание останавливается при уже существующей неразрешённой ссылке", async (t) => {
  const { mounts, createdNotes, writes } = await openTasksFixture(t, danglingCreateTaskMarkdown);
  const { title, projectPath } = createTaskCase;
  const result = await mounts.at(-1).element.props.onCreateTask({ title, projectPath });
  assert.equal(result.ok, false);
  assert.equal(createdNotes.size, 0);
  assert.deepEqual(writes, []);
});

test("создание сверяет проект перед созданием заметки после чтения исходника", async (t) => {
  const { mounts, controls, createdNotes, writes, projectNote } = await openTasksFixture(t, createTaskMarkdown);
  const { title, projectPath, redirectedProjectPath } = createTaskCase;
  controls.beforeReadSource = () => { projectNote.path = redirectedProjectPath; };
  const { onCreateTask } = mounts.at(-1).element.props;
  const result = await onCreateTask({ title, projectPath });
  assert.equal(result.ok, false);
  assert.equal(result.pending, undefined);
  assert.equal(createdNotes.size, 0);
  assert.deepEqual(writes, []);
});

test("повтор сохраняет частичный результат, если созданный файл уже в другой группе", async (t) => {
  const { mounts, controls, emitModify, createdNotes, writes } = await openTasksFixture(t, createTaskMarkdown);
  const { title, projectPath } = createTaskCase;
  const create = (pending) => mounts.at(-1).element.props.onCreateTask({ title, projectPath, pending });
  controls.beforeProcess = () => appendExternalListEdit(controls);
  const { pending } = await create();
  assert.ok(pending);

  controls.beforeProcess = undefined;
  controls.markdown = createTaskAlreadyToday;
  await emitModify();
  const retry = await create(pending);
  assert.equal(retry.ok, false);
  assert.deepEqual(retry.pending, pending);
  assert.match(retry.message, completionFeedback.duplicate);
  assert.deepEqual(writes, []);
  assert.equal(createdNotes.size, 1);
});

test("создание учитывает неразрешённую ссылку на заголовок той же заметки", async (t) => {
  const { mounts, createdNotes, writes } = await openTasksFixture(t, danglingHeadingTaskMarkdown);
  const { title, projectPath } = createTaskCase;
  const { onCreateTask } = mounts.at(-1).element.props;
  const result = await onCreateTask({ title, projectPath });
  assert.equal(result.ok, false);
  assert.match(result.message, completionFeedback.duplicate);
  assert.deepEqual(writes, []);
  assert.equal(createdNotes.size, 0);
});

test("настроенный значок проекта виден в карточке и в блоке «В работе»", async (t) => {
  const { controls, mounts, emitModify } = await openTasksFixture(t, completionCases[0].unchecked);
  const { projectIcons, emojiMatches, fallbackMatches } = iconizeFixture;
  controls.iconize = projectIcons;
  await emitModify();
  assert.equal([...mounts.at(-1).markup.matchAll(emojiMatches)].length, 2);

  controls.iconize = undefined;
  await emitModify();
  assert.equal([...mounts.at(-1).markup.matchAll(fallbackMatches)].length, 2);
});

test("значок проекта в корне игнорирует настройки несвязанного пути", async (t) => {
  const { controls, mounts, emitModify, projectNote } = await openTasksFixture(t, createTaskMarkdown);
  const { rootNote: { path, unrelated, emoji }, fallbackMatches } = iconizeFixture;
  projectNote.path = path;
  controls.iconize = unrelated;
  await emitModify();
  const { markup } = mounts.at(-1);
  assert.doesNotMatch(markup, emoji);
  assert.match(markup, fallbackMatches);
});

function findShownTask(groups, taskTitle) {
  const task = groups.flatMap(({ tasks }) => tasks).find(({ title }) => title === taskTitle);
  assert.ok(task);
  return task;
}

function moveShownTask(mounts, taskTitle = moveFeedback.title) {
  const { onMoveTask, state: { document: { groups } } } = mounts.at(-1).element.props;
  const task = findShownTask(groups, taskTitle);
  assert.equal(typeof onMoveTask, "function", "вкладка подключает команду переноса");
  return () => onMoveTask(task);
}

function reorderShownTask(mounts, destinationTitle, sourceTitle = reorderTasks.first) {
  const { onReorderTask, state: { document: { groups } } } = mounts.at(-1).element.props;
  const source = findShownTask(groups, sourceTitle);
  const { line } = findShownTask(groups, destinationTitle);
  assert.equal(typeof onReorderTask, "function", "вкладка подключает перестановку активных задач");
  return onReorderTask(source, line);
}

test("перестановка сохраняет активный порядок «В работе» и проекта после переоткрытия", async (t) => {
  const { first, last, expectedOrder } = reorderTasks;
  for (const { initial, reordered } of reorderCases) {
    const fixture = await openTasksFixture(t, initial);
    const { mounts, writes, leaves, ribbonClick } = fixture;
    await reorderShownTask(mounts, first);
    assert.deepEqual(writes, []);
    await reorderShownTask(mounts, last);
    assert.deepEqual(writes, [reordered]);

    await fixture.activeLeaf.view.onClose();
    leaves.pop();
    await ribbonClick();
    const { state: { document: { groups: [{ tasks }] } } } = mounts.at(-1).element.props;
    assert.deepEqual(Array.from(tasks, ({ title }) => title), expectedOrder);
  }
});

test("перестановка отвергает другую группу, выполненную задачу, комментарий и внешний конфликт", async (t) => {
  const { initial, annotated } = reorderCases[0];
  const { otherGroup, completed, second } = reorderTasks;
  const { mounts, notices, controls, writes, emitModify } = await openTasksFixture(t, initial);
  await reorderShownTask(mounts, otherGroup);
  await reorderShownTask(mounts, completed);
  assert.equal(controls.markdown, initial);

  controls.beforeProcess = () => appendExternalListEdit(controls);
  await reorderShownTask(mounts, second);
  assert.equal(controls.markdown, `${initial}${externalListEdit}`);
  assert.match(notices.at(-1), completionFeedback.conflict);

  controls.beforeProcess = undefined;
  controls.markdown = annotated;
  await emitModify();
  await reorderShownTask(mounts, second);
  assert.equal(controls.markdown, annotated);
  assert.match(notices.at(-1), moveFeedback.annotation);
  assert.deepEqual(writes, []);
});

test("перестановка сохраняет соседство комментариев на краях блока", async (t) => {
  const { second } = reorderTasks;
  for (const { title, markdown } of reorderWithEdgeText) {
    await t.test(title, async (subtest) => {
      const { mounts, notices, controls, writes } = await openTasksFixture(subtest, markdown);
      await reorderShownTask(mounts, second);
      assert.deepEqual(writes, []);
      assert.equal(controls.markdown, markdown);
      assert.match(notices.at(-1), moveFeedback.annotation);
    });
  }
});

test("комментарии на краях не мешают перестановке внутри блока", async (t) => {
  const { initial, reordered } = reorderInsideEdgeText;
  const { last, second } = reorderTasks;
  const { mounts, writes } = await openTasksFixture(t, initial);
  await reorderShownTask(mounts, last, second);
  assert.deepEqual(writes, [reordered]);
});

test("активная задача переносится в блок «В работе» по проекту и возвращается в начало проекта", async (t) => {
  for (const { initial, moved, returned } of moveCases) {
    const fixture = await openTasksFixture(t, initial);
    const { mounts, writes, leaves, ribbonClick, secondNote, renames } = fixture;
    const move = moveShownTask(mounts);
    assert.match(mounts.at(-1).markup, moveFeedback.toToday);
    await move();
    await move();
    assert.equal(secondNote.path, taskFileMove.workPath);
    assert.deepEqual(writes, [moved]);

    await fixture.activeLeaf.view.onClose();
    leaves.pop();
    await ribbonClick();
    assert.match(mounts.at(-1).markup, moveFeedback.toProject);
    await moveShownTask(mounts)();
    assert.equal(secondNote.path, taskFileMove.inboxPath);
    assert.deepEqual(renames, [taskFileMove.workPath, taskFileMove.inboxPath]);
    assert.deepEqual(writes, [moved, returned]);
  }
});

test("перенос сохраняет дополнительную ссылку, которую обновил Obsidian", async (t) => {
  const { initial, saved } = moveWithReference;
  const { controls, mounts, notices, renames, secondNote } = await openTasksFixture(t, initial);
  const { workPath } = taskFileMove;
  await moveShownTask(mounts)();
  assert.deepEqual(renames, [workPath]);
  assert.equal(secondNote.path, workPath);
  assert.equal(controls.markdown, saved);
  assert.deepEqual(notices, []);
});

test("перенос сохраняет внешнюю правку рядом с обновлённой ссылкой", async (t) => {
  const { controls, mounts, notices, secondNote, writes } = await openTasksFixture(t, moveWithReference.initial);
  const { inboxPath } = taskFileMove;
  controls.beforeProcess = () => appendExternalListEdit(controls);
  await moveShownTask(mounts)();
  assert.equal(secondNote.path, inboxPath);
  assert.match(notices.at(-1), completionFeedback.conflict);
  assert.ok(controls.markdown.endsWith(externalListEdit));
  assert.deepEqual(writes, []);
});

test("перенос сообщает фактический путь после неполного отката ссылки", async (t) => {
  const [{ initial }] = moveCases;
  const { controls, mounts, notices, secondNote, writes } = await openTasksFixture(t, initial);
  const { inboxPath, writeFailure } = taskFileMove;
  controls.beforeProcess = () => {
    controls.updateLinksAfterRename = false;
    throw new Error(writeFailure);
  };
  await moveShownTask(mounts)();
  assert.equal(secondNote.path, inboxPath);
  assert.ok(notices.at(-1)?.includes(inboxPath));
  assert.deepEqual(writes, []);
});

test("перенос сообщает фактический путь после внешнего перемещения того же файла", async (t) => {
  const [{ initial }] = moveCases;
  const fixture = await openTasksFixture(t, initial);
  const { activeLeaf: { app: { fileManager } }, controls, mounts, notices, secondNote, writes } = fixture;
  const { externalPath } = taskFileMove;
  controls.beforeProcess = () => fileManager.renameFile(secondNote, externalPath);
  await moveShownTask(mounts)();
  assert.equal(secondNote.path, externalPath);
  assert.ok(notices.at(-1)?.includes(externalPath));
  assert.deepEqual(writes, []);
});

test("перенос сохраняет исходный файл при занятом пути и отсутствии work", async (t) => {
  const [{ initial }] = moveCases;
  const { mounts, controls, notices, renames, writes, secondNote } = await openTasksFixture(t, initial);
  controls.workAvailable = false;
  await moveShownTask(mounts)();
  assert.match(notices.at(-1), taskFileMove.missingFolder);
  controls.workAvailable = true;
  controls.unindexedPaths = [taskFileMove.workPath];
  await moveShownTask(mounts)();
  assert.match(notices.at(-1), taskFileMove.occupied);
  assert.equal(secondNote.path, taskFileMove.inboxPath);
  assert.deepEqual(renames, []);
  assert.deepEqual(writes, []);
});

test("перенос отменяется при внешней правке, дубле, пояснении и повторном блоке «В работе»", async (t) => {
  const { initial } = moveCases[0];
  const { mounts, notices, controls, writes, emitModify, projectNote, secondNote, renames } = await openTasksFixture(t, initial);
  controls.updateLinksAfterRename = false;
  controls.beforeProcess = () => appendExternalListEdit(controls);
  await moveShownTask(mounts)();
  assert.equal(controls.markdown, `${initial}${externalListEdit}`);
  assert.match(notices.at(-1), completionFeedback.conflict);
  assert.equal(secondNote.path, taskFileMove.inboxPath);
  assert.deepEqual(renames, [taskFileMove.workPath, taskFileMove.inboxPath]);

  controls.beforeProcess = () => { controls.projectLinkDestination = null; };
  await moveShownTask(mounts)();
  assert.equal(controls.markdown, `${initial}${externalListEdit}`);
  assert.match(notices.at(-1), moveFeedback.projectSection);

  controls.projectLinkDestination = projectNote;
  controls.beforeProcess = undefined;

  const { duplicate, annotation, todayHeading, mixedHeadings } = ambiguousMoveCases;
  for (const [markdown, notice] of [
    [duplicate, completionFeedback.duplicate],
    [annotation, moveFeedback.annotation],
    [todayHeading, moveFeedback.todayHeading],
    [mixedHeadings, moveFeedback.todayHeading],
  ]) {
    controls.markdown = markdown;
    await emitModify();
    await moveShownTask(mounts)();
    assert.equal(controls.markdown, markdown);
    assert.match(notices.at(-1), notice);
  }
  assert.deepEqual(writes, []);
});

test("кнопка переноса в блок «В работе» скрыта у выполненной задачи", async (t) => {
  const { mounts, writes } = await openTasksFixture(t, completedMove);
  const { markup } = mounts.at(-1);
  assert.doesNotMatch(markup, moveFeedback.moveButton);
  assert.deepEqual(writes, []);
});

test("перенос сохраняет задачу рядом с предшествующим комментарием", async (t) => {
  const { controls, mounts, notices, writes } = await openTasksFixture(t, moveAfterComment);
  await moveShownTask(mounts)();
  assert.deepEqual(writes, []);
  assert.equal(controls.markdown, moveAfterComment);
  assert.match(notices.at(-1), moveFeedback.annotation);
});

test("перенос отменяется, когда другой проект переезжает в ту же папку перед записью", async (t) => {
  const { initial } = moveCases[0];
  const { controls, mounts, notices, projectNote, writes } = await openTasksFixture(t, initial);
  const { taskTitle, renamedProjectPath } = moveProjectConflict;
  controls.beforeProcess = () => { projectNote.path = renamedProjectPath; };

  await moveShownTask(mounts, taskTitle)();
  assert.deepEqual(writes, []);
  assert.equal(controls.markdown, initial);
  assert.match(notices.at(-1), moveFeedback.projectSection);
});

test("дубль свойства периода оставляет просмотр и отключает команды записи", async (t) => {
  const { mounts, writes } = await openTasksFixture(t, moveWithDuplicatePeriod);
  const { markup, element: { props } } = mounts.at(-1);
  const { onMoveTask, onSetCompleted, onChangePeriod } = props;
  assert.match(markup, moveFeedback.duplicatePeriod);
  assert.match(markup, moveFeedback.disabledMove);
  assert.equal(onMoveTask, undefined);
  assert.equal(onSetCompleted, undefined);
  assert.equal(onChangePeriod, undefined);
  assert.deepEqual(writes, []);
});

test("переключатель называет следующее действие с выполненными задачами", async () => {
  const { TasksToolbar } = await loadTaskComponent(taskComponents.toolbar);

  for (const { visible, next, label } of completedVisibilityCases) {
    let requested;
    const toolbar = TasksToolbar({ showCompleted: visible, onShowCompletedChange: (value) => { requested = value; } });
    assert.ok(renderToStaticMarkup(toolbar).includes(label));
    const tools = toolbar.props.children.find(({ props }) => props.role === "group");
    const toggle = tools?.props.children.find(({ props }) => props["aria-label"] === label);
    assert.ok(toggle);
    toggle.props.onClick();
    assert.equal(requested, next);
  }
});

test("отметка записывает порядок выполненных, снятие возвращает задачу в конец активных", async (t) => {
  const [first, second] = taskCompletionOrder;
  for (const [initial, firstChecked, secondChecked, secondRestored] of completionOrderCases) {
    const fixture = await openTasksFixture(t, initial);
    const { mounts, writes, leaves, ribbonClick } = fixture;
    const setCompletion = async (title, checked) => {
      const { onSetCompleted, state: { document } } = mounts.at(-1).element.props;
      const task = document.groups.flatMap(({ tasks }) => tasks).find((row) => row.title === title);
      assert.ok(task, title);
      await onSetCompleted(task, checked);
    };

    await setCompletion(first, true);
    await setCompletion(second, true);
    await setCompletion(completionArchiveCase.secondCompletedTitle, true);
    assert.deepEqual(writes, [firstChecked, secondChecked]);

    await fixture.activeLeaf.view.onClose();
    leaves.pop();
    await ribbonClick();
    await setCompletion(completionArchiveCase.secondCompletedTitle, false);
    assert.deepEqual(writes, [firstChecked, secondChecked, secondRestored]);
  }
});

function visibleTaskLabels(markup) {
  return [...markup.matchAll(taskCheckboxLabel)].map(([, title]) => title);
}

test("ранее отмеченные строки видны по умолчанию после активных даже в смешанном списке", async (t) => {
  const { mounts, writes } = await openTasksFixture(t, legacyTodayCompletionOrder);
  const { markup } = mounts.at(-1);
  assert.match(markup, tasksDesign.showCompleted);
  assert.deepEqual(visibleTaskLabels(markup), visibleTaskOrderBeforeWrite);
  assert.deepEqual(writes, []);
});

async function openWithViewSettings(settings, markdown) {
  const fixture = await createCurrentTasksFixture({ settings });
  const { controls, mounts, ribbonClick, writes } = fixture;
  controls.markdown = markdown;
  await ribbonClick();
  const { markup, element: { props: { preferences } } } = mounts.at(-1);
  return { fixture, markup, preferences, writes };
}

function pauseSettingsSave(settings, isVisible) {
  const { promise: started, resolve: announceStart } = Promise.withResolvers();
  const { promise: paused, resolve: resume } = Promise.withResolvers();
  settings.beforeSave = ({ showCompleted: isCompletedVisible }) => {
    if (isCompletedVisible !== isVisible) return;
    announceStart();
    return paused;
  };
  return { started, resume };
}

test("видимость выполненных восстанавливается после перезапуска плагина", async () => {
  const markdown = legacyTodayCompletionOrder;
  const settings = { data: existingPluginSettings };
  const initial = await openWithViewSettings(settings, markdown);
  assert.match(initial.markup, tasksDesign.hideCompleted);
  assert.deepEqual(visibleTaskLabels(initial.markup), activeTaskOrder);

  const { started, resume } = pauseSettingsSave(settings, true);
  const show = initial.preferences.setCompletedVisible(true);
  await started;
  const hide = initial.preferences.setCompletedVisible(false);
  resume();
  await Promise.all([show, hide]);
  await initial.fixture.activeLeaf.view.onClose();

  const hidden = await openWithViewSettings(settings, markdown);
  assert.match(hidden.markup, tasksDesign.hideCompleted);
  assert.deepEqual(visibleTaskLabels(hidden.markup), activeTaskOrder);
  assert.deepEqual(settings.data, existingPluginSettings);
  settings.beforeSave = undefined;
  await hidden.preferences.setCompletedVisible(true);
  await hidden.fixture.activeLeaf.view.onClose();

  const visible = await openWithViewSettings(settings, markdown);
  assert.match(visible.markup, tasksDesign.showCompleted);
  assert.deepEqual(visibleTaskLabels(visible.markup), visibleTaskOrderBeforeWrite);
  assert.deepEqual(settings.data, visiblePluginSettings);
  assert.deepEqual([...initial.writes, ...hidden.writes, ...visible.writes], []);
  await visible.fixture.activeLeaf.view.onClose();
});

test("свёрнутые проекты и видимость выполненных сохраняются вместе и восстанавливаются", async () => {
  const [{ markdown }] = transferTaskCases;
  const { both, first, second, afterSave } = collapsedProjectSettings;
  const settings = { data: existingPluginSettings };
  const initial = await openWithViewSettings(settings, markdown);
  assert.match(initial.markup, tasksDesign.collapseProjects);
  const { started, resume } = pauseSettingsSave(settings, false);
  const collapse = initial.preferences.setProjectsCollapsed(both, true);
  await started;
  const show = initial.preferences.setCompletedVisible(true);
  resume();
  await Promise.all([collapse, show]);
  await initial.fixture.activeLeaf.view.onClose();

  const reopened = await openWithViewSettings(settings, markdown);
  assert.match(reopened.markup, tasksDesign.expandProjects);
  assert.match(reopened.markup, tasksDesign.showCompleted);
  assert.equal(reopened.preferences.get().showCompleted, true);
  assert.deepEqual([...reopened.preferences.get().collapsedProjects], both);
  assert.deepEqual(settings.data, afterSave);
  await reopened.preferences.setProjectsCollapsed(first, false);
  assert.deepEqual([...reopened.preferences.get().collapsedProjects], second);
  await reopened.fixture.activeLeaf.view.onClose();
  assert.deepEqual([...initial.writes, ...reopened.writes], []);
});

test("заголовки проектов считают активные задачи при любом состоянии карточки", async (t) => {
  const { markdown, singleProject, expected, projectGrip } = projectHeadingCountCase;
  const { mounts, emitModify } = await openTasksFixture(t, markdown);
  const markup = () => mounts.at(-1).markup;
  const { preferences } = mounts.at(-1).element.props;
  const { both, first } = collapsedProjectSettings;
  async function checkHeadingsAfter(change) {
    await change;
    await emitModify();
    assert.deepEqual(readHeadingCounts(markup()), expected);
  }

  await checkHeadingsAfter(preferences.setCompletedVisible(false));
  assert.doesNotMatch(markup(), projectGrip);
  await checkHeadingsAfter(preferences.setCompletedVisible(true));
  await checkHeadingsAfter(preferences.setProjectsCollapsed(both, true));
  assert.equal([...markup().matchAll(projectGrip)].length, 2);
  await checkHeadingsAfter(preferences.setCompletedVisible(false));
  await checkHeadingsAfter(preferences.setProjectsCollapsed(first, false));
  assert.doesNotMatch(markup(), projectGrip);

  const single = await openTasksFixture(t, singleProject);
  await single.mounts.at(-1).element.props.preferences.setProjectsCollapsed(first, true);
  await single.emitModify();
  assert.doesNotMatch(single.mounts.at(-1).markup, projectGrip);
});

test("перестановка проектов сохраняет целые секции и защищает внешнюю правку", async (t) => {
  const eol = "\r\n";
  const prefix = ["---", "period_start:", "period_end:", "---", ""].join(eol);
  const first = ["## [[Мастерская]]", "- [ ] [[Черновик]]", "### Подробности", "Примечание", "```md", "## Пример", "```"].join(eol);
  const fixed = ["## В работе", "## Дополнительное", "Служебный текст"].join(eol);
  const last = ["## [[Блог]]", "Текст блога"].join(eol);
  const before = [prefix, first, fixed, last].join(eol);
  const expected = [prefix, last, fixed, first].join(eol);
  const { mounts, controls, writes } = await openTasksFixture(t, before);
  const { onReorderProject, state: { document: { groups } } } = mounts.at(-1).element.props;
  assert.equal(typeof onReorderProject, "function");
  const [studio, blog] = groups.filter(({ kind }) => kind === "project");
  await onReorderProject(studio.line, blog.line);
  assert.equal(controls.markdown, expected);
  const refreshed = mounts.at(-1).element.props;
  const [newBlog, newStudio] = refreshed.state.document.groups.filter(({ kind }) => kind === "project");
  const today = refreshed.state.document.groups.find(({ kind }) => kind === "today");
  assert.equal(newBlog.title, blog.title);
  assert.equal(newStudio.title, studio.title);
  await refreshed.onReorderProject(newBlog.line, today.line);
  assert.equal(controls.markdown, expected);
  appendExternalListEdit(controls);
  await refreshed.onReorderProject(newBlog.line, newStudio.line);
  assert.deepEqual(writes, [expected]);
  assert.equal(controls.markdown, `${expected}${externalListEdit}`);
});

test("перестановка проектов игнорирует заголовки и задачи в комментариях Obsidian", async (t) => {
  const { before, after, hidden, links } = commentedProjectOrder;
  const { mounts, controls, writes } = await openTasksFixture(t, before);
  const current = () => mounts.at(-1);
  const projects = () => current().element.props.state.document.groups.filter(({ kind }) => kind === "project");
  const [first, second] = projects();
  assert.equal(projects().length, 2);
  assert.deepEqual(Array.from(first.tasks, ({ link }) => link), links);
  assert.doesNotMatch(current().markup, hidden);

  await current().element.props.onReorderProject(first.line, second.line);
  assert.equal(controls.markdown, after);
  assert.doesNotMatch(current().markup, hidden);
  const [newFirst, newSecond] = projects();
  assert.equal(newFirst.title, second.title);
  assert.equal(newSecond.title, first.title);
  assert.deepEqual(Array.from(newSecond.tasks, ({ link }) => link), links);

  await current().element.props.onReorderProject(newFirst.line, newSecond.line);
  assert.equal(controls.markdown, before);
  assert.deepEqual(writes, [after, before]);
});

test("перестановка задач не отделяет строку от открытого в ней комментария Obsidian", async (t) => {
  const { attachedComment, hidden, links } = commentedProjectOrder;
  const { mounts, controls, writes } = await openTasksFixture(t, attachedComment);
  const { markup, element: { props: { onReorderTask, state: { document: { groups } } } } } = mounts.at(-1);
  const [project] = groups.filter(({ kind }) => kind === "project");
  assert.deepEqual(Array.from(project.tasks, ({ link }) => link), [...links].reverse());
  assert.doesNotMatch(markup, hidden);
  const [first, second] = project.tasks;
  await onReorderTask(second, first.line);
  assert.equal(controls.markdown, attachedComment);
  assert.deepEqual(writes, []);
});

test("сохранённое сворачивание применяется к одной карточке из двух с общей проектной заметкой", async (t) => {
  const { settings, firstCollapsed, secondExpanded } = repeatedProjectPanels;
  const { fixture, markup, writes } = await openWithViewSettings({ data: settings }, repeatedBlogPanels);
  t.after(() => fixture.activeLeaf.view.onClose());

  assert.match(markup, firstCollapsed);
  assert.match(markup, secondExpanded);
  assert.match(markup, tasksDesign.collapseProjects);
  assert.deepEqual(writes, []);
});

test("после перестановки заголовков восстанавливается состояние той же карточки", async (t) => {
  const { legacySecondSettings, migratedSecondSettings, firstExpanded, secondCollapsed } = repeatedProjectPanels;
  const settings = { data: legacySecondSettings };
  const initial = await openWithViewSettings(settings, repeatedBlogPanels);
  assert.match(initial.markup, firstExpanded);
  assert.match(initial.markup, secondCollapsed);
  await initial.fixture.activeLeaf.view.onClose();

  const reopened = await openWithViewSettings(settings, reorderedBlogPanels);
  t.after(() => reopened.fixture.activeLeaf.view.onClose());
  assert.match(reopened.markup, secondCollapsed);
  assert.match(reopened.markup, firstExpanded);
  assert.deepEqual(settings.data, migratedSecondSettings);
  assert.deepEqual([...initial.writes, ...reopened.writes], []);
});

test("галочка сохраняет текст между задачами и блокирует перестановку через него", async (t) => {
  const { mounts, notices, writes } = await openTasksFixture(t, completionAcrossAnnotation);
  await completeFirstTask(mounts);
  assert.deepEqual(writes, []);
  assert.match(notices.at(-1), completionFeedback.interleaved);

  const { onSetCompleted, state: { document } } = mounts.at(-1).element.props;
  const [group] = document.groups;
  await onSetCompleted(group.tasks.at(-1), true);
  assert.deepEqual(writes, [completionAlongsideAnnotation]);
});

test("одна активная и одна выполненная задача не показывают ручки перетаскивания", async (t) => {
  const { mounts } = await openTasksFixture(t, completionWithOneActiveTask);
  assert.doesNotMatch(mounts.at(-1).markup, taskGripWithIcon);
});

test("снятие галочки не меняет соседей комментария при перестановке по одну сторону", async (t) => {
  const { mounts, notices, writes } = await openTasksFixture(t, completedBeforeAnnotation);
  const { onSetCompleted, state: { document } } = mounts.at(-1).element.props;
  const [group] = document.groups;
  const [, task] = group.tasks;

  await onSetCompleted(task, false);

  assert.deepEqual(writes, []);
  assert.match(notices.at(-1), completionFeedback.interleaved);
});

test("галочка отвергает ID, продублированный после загрузки списка", async (t) => {
  const { controls, mounts, notices, writes } = await openTasksFixture(t, completionWithTwoTasks);
  controls.secondTaskMarkdown = taskNoteMarkdown;

  await completeFirstTask(mounts);

  assert.deepEqual(writes, []);
  assert.match(notices.at(-1), completionFeedback.duplicate);
});

test("галочка отвергает короткую ссылку, сменившую цель перед записью", async (t) => {
  const { controls, mounts, notices, replacementNote, writes } = await openTasksFixture(t, completionWithShortLink);
  controls.updateLinksAfterRename = false;
  controls.beforeProcess = () => { controls.shortLinkDestination = replacementNote; };

  await completeFirstTask(mounts);

  assert.deepEqual(writes, []);
  assert.match(notices.at(-1), completionArchiveCase.partial);
});

test("оборванный заголовок следующего блока не мешает отметить задачу корректного проекта", async (t) => {
  const { unchecked, checked } = completionBeforeBrokenHeading;
  const { mounts, writes } = await openTasksFixture(t, unchecked);

  await completeFirstTask(mounts);

  assert.deepEqual(writes, [checked]);
});

test("псевдоним проекта сохраняет его цвет и эмодзи в карточке и в блоке «В работе»", async (t) => {
  const { mounts } = await openTasksFixture(t, aliasedBlogTasks);
  const { markup } = mounts.at(-1);
  const { panel, todayPrefix } = aliasedBlogExpected;

  assert.match(markup, panel);
  assert.match(markup, todayPrefix);
});

test("галочки недоступны, пока предыдущая запись не закончилась", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, ribbonClick, writes } = fixture;
  const { unchecked, checked } = standardCompletionArchive[0];
  controls.markdown = unchecked;
  await ribbonClick();
  const { onSetCompleted, state: { document } } = mounts.at(-1).element.props;
  const [task] = document.groups.flatMap((group) => group.tasks);
  const entered = Promise.withResolvers();
  const continueWrite = Promise.withResolvers();
  controls.beforeProcess = () => {
    entered.resolve();
    return continueWrite.promise;
  };
  const write = onSetCompleted(task, true);
  await entered.promise;
  assert.equal(mounts.at(-1).element.props.onSetCompleted, undefined);
  assert.match(mounts.at(-1).markup, completionFeedback.disabled);
  await onSetCompleted(task, false);
  continueWrite.resolve();
  await write;
  assert.deepEqual(writes, [checked]);
  await fixture.activeLeaf.view.onClose();
});

test("обычная вкладка включает галочки, а открытие только читает Markdown", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, ribbonClick, writes } = fixture;
  controls.markdown = completionCases[0].unchecked;
  await ribbonClick();
  assert.equal(typeof mounts.at(-1).element.props.onSetCompleted, "function");
  assert.doesNotMatch(mounts.at(-1).markup, completionFeedback.disabled);
  assert.deepEqual(writes, []);
  await fixture.activeLeaf.view.onClose();
});

test("список применяет только актуальное чтение и освобождает подписки при закрытии", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, listeners, ribbonClick, emitModify } = fixture;
  await ribbonClick();

  let finishOldRead;
  controls.nextRead = new Promise((resolve) => { finishOldRead = resolve; });
  await emitModify();
  controls.markdown = propertyTasks;
  await emitModify();
  finishOldRead(obsoleteTasks);
  await new Promise(setImmediate);

  const { markup, element } = mounts.at(-1);
  assert.match(markup, todayGroup);
  assert.match(markup, missingNote);
  assert.doesNotMatch(markup, obsoleteGroup);
  const [today] = element.props.state.document.groups;
  const [task] = today.tasks;
  assert.equal(task.id, taskId);
  assert.equal(task.project, projectAlias);
  assert.match(markup, missingProject);

  controls.sourceAvailable = false;
  await emitModify();
  assert.match(mounts.at(-1).markup, missingSource);
  await fixture.activeLeaf.view.onClose();
  assert.equal(listeners.size, 0);
});

test("ссылки учитывают закрепление, модификатор и историю вкладки", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, leaves, mounts, notices, listeners, openedNotes, note, projectNote, workspace, ribbonClick } = fixture;
  controls.markdown = propertyTasks;
  await ribbonClick();

  const { element } = mounts.at(-1);
  const [today, projectGroup] = element.props.state.document.groups;
  const [task] = today.tasks;
  const actionLeaf = fixture.activeLeaf;
  const destinations = [[task.link, note.path], [projectGroup.link, projectNote.path]];

  for (const [link, expectedPath] of destinations) {
    await mounts.at(-1).element.props.onOpenNote(link);
    assert.equal(openedNotes.at(-1), expectedPath);
    assert.equal(leaves.length, 1, "незакреплённый список открывает заметку в той же вкладке");
    assert.equal(fixture.activeLeaf, actionLeaf);
    await actionLeaf.goBack();
    assert.match(mounts.at(-1).markup, viewHeading);
  }

  openedNotes.length = 0;
  const actionView = actionLeaf.view;
  const { element: pinnedElement, markup } = mounts.at(-1);
  const { onOpenNote } = pinnedElement.props;
  actionLeaf.pinned = true;
  assert.equal(actionView.navigation, true, "страница участвует в истории Obsidian");
  await onOpenNote(task.link);
  assert.deepEqual(openedNotes, [note.path]);
  assert.equal(leaves.length, 2, "обычная ссылка задачи открывает отдельную вкладку");
  assert.equal(fixture.activeLeaf, leaves[1], "заметка задачи получает фокус");

  await workspace.revealLeaf(actionLeaf);
  await onOpenNote(projectGroup.link);
  assert.deepEqual(openedNotes, [note.path, projectNote.path]);
  assert.equal(leaves.length, 3, "заголовок проекта открывает отдельную вкладку");
  assert.equal(fixture.activeLeaf, leaves[2], "заметка проекта получает фокус");
  assert.equal(actionLeaf.view, actionView, "список остаётся открытым в исходной вкладке");
  assert.equal(actionLeaf.history.length, 0, "переходы не попадают в историю исходной вкладки");
  assert.equal(listeners.size, 4, "список продолжает получать обновления");
  assert.match(markup, projectLink);

  await workspace.revealLeaf(actionLeaf);
  controls.failNextNoteOpen = true;
  await onOpenNote(task.link);
  assert.equal(leaves.length, 3, "после ошибки не остаётся пустая вкладка");
  assert.equal(fixture.activeLeaf, actionLeaf);
  assert.equal(notices.at(-1), noteOpenFailed);

  actionLeaf.pinned = false;
  await onOpenNote(task.link, true);
  assert.equal(leaves.length, 4, "Ctrl/Cmd+клик открывает вкладку без закрепления списка");
  assert.equal(fixture.activeLeaf, leaves[3]);
});

test("история вкладки возвращает из статистики сначала к задачам, затем к предыдущей заметке", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, note, writes, ribbonClick } = fixture;
  const { heading, backButton, firstListPosition, nextListPosition } = statisticsNavigation;
  controls.markdown = propertyTasks;
  await ribbonClick();
  const leaf = fixture.activeLeaf;
  const { type } = leaf.getViewState();
  await leaf.openFile(note, { active: true });
  leaf.history.length = 0;
  await leaf.setViewState({ type });
  const listView = leaf.view;
  const current = () => mounts.at(-1).element.props;

  listView.contentEl.scrollTop = firstListPosition;
  await current().onOpenStatistics?.();
  assert.equal(leaf.history.length, 2, "переход в статистику добавляет список в историю вкладки");
  assert.match(mounts.at(-1).markup, heading);
  assert.doesNotMatch(mounts.at(-1).markup, backButton, "в статистике нет отдельной стрелки");
  await leaf.goBack();
  assert.equal(leaf.view, listView, "список остаётся в той же вкладке и сохраняет экземпляр React");
  assert.doesNotMatch(mounts.at(-1).markup, heading);
  assert.equal(current().statisticsReturnScroll, firstListPosition);

  listView.contentEl.scrollTop = nextListPosition;
  await leaf.goForward();
  assert.match(mounts.at(-1).markup, heading);
  await leaf.goBack();
  assert.doesNotMatch(mounts.at(-1).markup, heading);
  assert.equal(current().statisticsReturnScroll, nextListPosition);
  assert.equal(leaf.history.length, 1, "штатный возврат использует один шаг истории");

  await leaf.goBack();
  assert.equal(leaf.getViewState().state.file, note.path);
  assert.deepEqual(writes, []);
});

test("восстановленная из истории статистика возвращает на прежнюю позицию списка", async () => {
  const { heading, firstListPosition } = statisticsNavigation;
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, note, projectNote, ribbonClick } = fixture;
  controls.markdown = propertyTasks;
  await ribbonClick();
  const leaf = fixture.activeLeaf;
  const { type } = leaf.getViewState();
  await leaf.openFile(note);
  await leaf.setViewState({ type });
  const firstView = leaf.view;
  firstView.contentEl.scrollTop = firstListPosition;
  await mounts.at(-1).element.props.onOpenStatistics();
  await leaf.openFile(projectNote);
  await leaf.goBack();
  assert.notEqual(leaf.view, firstView);
  assert.match(mounts.at(-1).markup, heading);

  await leaf.goBack();
  assert.doesNotMatch(mounts.at(-1).markup, heading);
  assert.equal(mounts.at(-1).element.props.statisticsReturnScroll, firstListPosition);
  await leaf.goBack();
  assert.equal(leaf.getViewState().state.file, note.path);
});

test("сохранённое состояние статистики без истории открывает список в той же вкладке", async () => {
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, ribbonClick, workspace } = fixture;
  const { heading } = statisticsNavigation;
  controls.markdown = propertyTasks;
  await ribbonClick();
  await mounts.at(-1).element.props.onOpenStatistics();
  const { type, state } = fixture.activeLeaf.getViewState();
  const otherLeaf = workspace.getLeaf("tab");
  await otherLeaf.setViewState({ type, state });
  assert.doesNotMatch(mounts.at(-1).markup, heading);
  assert.match(mounts.at(-1).markup, statisticsButton);
  assert.equal(otherLeaf.history.length, 0);
  assert.deepEqual(fixture.activeLeaf.getViewState().state, state);

  await mounts.at(-1).element.props.onOpenStatistics();
  assert.match(mounts.at(-1).markup, heading);
  await otherLeaf.goBack();
  assert.doesNotMatch(mounts.at(-1).markup, heading);
});

test("нажатие колёсиком по ссылке открывает новую вкладку", async () => {
  const { NoteLink } = await loadTaskComponent(taskComponents.noteLink);

  const opened = [];
  const link = NoteLink({
    note: projectLinkNote,
    onOpenNote: async (...args) => opened.push(args),
  });
  const { onAuxClick } = link.props;
  assert.equal(typeof onAuxClick, "function", "ссылка обрабатывает нажатие колёсиком");
  onAuxClick({ button: rightButton, preventDefault: () => assert.fail("правый клик сохраняет стандартное действие") });
  assert.deepEqual(opened, []);

  let prevented = false;
  onAuxClick({ button: middleButton, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(opened, [[projectLinkNote.link, true]]);
});

test("режим VS Code читает локальный путь и пересобирает React после правки", async (t) => {
  const fixtureParent = join(project, "node_modules");
  const fixture = await mkdtemp(join(fixtureParent, ".pfa-watch-"));
  const vault = join(fixture, "vault");
  let child;
  let closed;
  t.after(async () => {
    if (child?.exitCode === null && child.signalCode === null) child.kill();
    await closed;
    await removeFixture(fixture, fixtureParent);
  });

  await mkdir(join(vault, obsidianDirectory), { recursive: true });
  for (const path of scriptFiles) {
    await cp(join(project, path), join(fixture, path), { recursive: true });
  }
  await writeFile(join(fixture, environmentFile), `${environmentVariable}='${vault}'\n`);
  const env = { ...process.env };
  delete env[environmentVariable];
  child = spawn(
    process.execPath,
    [`--env-file=${environmentFile}`, join(fixture, buildScript), configuredWatchOption],
    { cwd: fixture, env, timeout: 24000, stdio: ["ignore", "ignore", "pipe"] },
  );
  let errors = "";
  child.stderr.setEncoding("utf8").on("data", (text) => {
    errors = `${errors}${text}`;
  });
  closed = once(child, "close");

  const output = join(vault, obsidianDirectory, pluginsDirectory, pluginId);
  const marker = join(output, markerFile);
  const ready = await waitForBuild(child, () => existsSync(marker));
  assert.ok(ready, `после сборки должен появиться ${markerFile}\n${errors}`);
  const manifest = JSON.parse(await readFile(join(output, manifestFile), "utf8"));
  const pkg = JSON.parse(await readFile(join(project, "package.json"), "utf8"));
  assert.equal(manifest.id, pluginId);
  assert.equal(manifest.version, pkg.version);
  const bundle = join(output, scriptFile);
  assert.match(await readFile(bundle, "utf8"), expectedViewType);
  assert.match(await readFile(join(output, styleFile), "utf8"), expectedThemeVariable);

  const component = join(fixture, ...componentPath);
  const before = await readFile(component, "utf8");
  const after = before.replace(originalHeadingContent, probe);
  assert.notEqual(after, before, "пробная правка меняет JSX");
  await writeFile(component, after);
  const rebuilt = await waitForBuild(child, async () =>
    (await readFile(bundle, "utf8")).includes(probe),
  );
  assert.ok(rebuilt, `новый текст должен появиться в ${scriptFile}\n${errors}`);
});

test("watch отклоняет путь без конфигурации Obsidian", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pfa-invalid-"));
  t.after(() => removeFixture(directory));
  const result = spawnSync(process.execPath, [config, explicitWatchOption, directory], {
    cwd: project,
    encoding: "utf8",
    timeout: 10000,
  });
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, expectedConfigDirectory);
  assert.equal(existsSync(join(directory, obsidianDirectory)), false);
});
