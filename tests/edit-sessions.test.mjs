import assert from "node:assert/strict";
import { test } from "node:test";
import { editSessions, openEditSessions } from "./fixtures/edit-sessions.mjs";

const { first, second, third, original, originalId, body, foreignMarkdown, occupiedWork, customProperty, recurringProperty, idProperty } = editSessions;

test("012 редактирование превращает исходник в первую сессию и добавляет остальные сразу за ним", async (t) => {
  const { props, vault, groups, note, request } = await openEditSessions(t);
  const foreign = await vault.create(occupiedWork, foreignMarkdown);
  const result = await props().onRenameTask(request({ isRecurring: true, sessionCount: 2 }));
  assert.ok(result.ok, result.message);
  assert.equal(result.taskPath, first);
  assert.equal(note.path, first);
  const [project] = groups().filter(({ kind }) => kind === "project");
  const [converted, additional] = project.tasks;
  assert.equal(converted.id, originalId);
  assert.equal(converted.isRecurring, true);
  assert.equal(additional.notePath, third);
  assert.notEqual(additional.id, originalId);
  assert.equal(additional.isRecurring, true);
  assert.equal(await vault.read(foreign), foreignMarkdown);
  const saved = await vault.read(note);
  assert.match(saved, customProperty);
  assert.match(saved, recurringProperty);
  assert.ok(saved.endsWith(body));
});

test("012 открытая форма не отменяет внешнюю смену повтора, даже пока индекс не обновился", async (t) => {
  for (const isRefreshed of [true, false]) {
    const { props, note, request, controls, emitModify } = await openEditSessions(t);
    for (const modified of editSessions.externalModes) {
      const draft = request({ isRecurring: false });
      controls.taskMarkdown = modified;
      if (isRefreshed) await emitModify(note);
      const result = await props().onRenameTask(draft);
      assert.equal(result.ok, false);
      assert.equal(note.path, original);
      assert.equal(controls.taskMarkdown, modified);
      assert.equal(controls.markdown, draft.sourceMarkdown);
      if (!isRefreshed) await emitModify(note);
    }
  }
});

test("012 редактор повторяет частичную запись серии с теми же файлами и ID", async (t) => {
  const { props, controls, vault, request, groups } = await openEditSessions(t);
  const initial = request({ isRecurring: true, sessionCount: 3 });
  controls.beforeProcess = () => { throw new Error(editSessions.sourceFailure); };
  const partial = await props().onRenameTask(initial);
  assert.equal(partial.ok, false);
  assert.ok(partial.pending);
  assert.equal(typeof partial.latestSourceMarkdown, "string");
  const created = [vault.getFileByPath(second), vault.getFileByPath(third)];
  assert.ok(created.every(Boolean));
  const ids = await Promise.all(created.map(async (file) => (await vault.read(file)).match(idProperty)?.[1]));
  controls.beforeProcess = undefined;
  const retry = await props().onRenameTask({ ...initial, pending: partial.pending, sourceMarkdown: partial.latestSourceMarkdown });
  assert.ok(retry.ok, retry.message);
  assert.equal(retry.taskPath, first);
  const [project] = groups().filter(({ kind }) => kind === "project");
  assert.deepEqual(Array.from(project.tasks, (task) => [task.notePath, task.id]), [[first, originalId], [second, ids[0]], [third, ids[1]]]);
  assert.equal(vault.getFileByPath(original), null);
});

test("012 из «В работе» исходник переходит в work, дополнительные строки идут перед очередью проекта", async (t) => {
  const { initialToday, firstToday } = editSessions;
  const { props, groups, request, note } = await openEditSessions(t, initialToday);
  const [beforeToday, beforeProject] = groups();
  const result = await props().onRenameTask(request({ isRecurring: true, sessionCount: 2 }));
  assert.ok(result.ok, result.message);
  assert.equal(result.taskPath, firstToday);
  assert.equal(note.path, firstToday);
  const [today, project] = groups();
  assert.equal(today.tasks.length, beforeToday.tasks.length);
  assert.equal(today.tasks[0].id, originalId);
  assert.equal(project.tasks[0].notePath, second);
  assert.deepEqual(Array.from(project.tasks.slice(1), ({ link }) => link), Array.from(beforeProject.tasks, ({ link }) => link));
});

test("012 поздняя коллизия исходника в другой папке возвращает свой recurring и сохраняет чужой файл", async (t) => {
  const { firstToday: occupied } = editSessions;
  const { request, props, controls, vault, note } = await openEditSessions(t);
  controls.afterFrontmatter = async () => {
    controls.afterFrontmatter = undefined;
    await vault.create(occupied, foreignMarkdown);
  };
  const result = await props().onRenameTask(request({ isRecurring: true, sessionCount: 1 }));
  assert.equal(result.ok, false);
  assert.equal(result.pending, undefined);
  assert.equal(note.path, original);
  assert.doesNotMatch(await vault.read(note), recurringProperty);
  assert.deepEqual(controls.markdown, editSessions.initial);
  assert.equal(await vault.read(vault.getFileByPath(occupied)), foreignMarkdown);
  const retry = await props().onRenameTask(request({ isRecurring: true, sessionCount: 1 }));
  assert.ok(retry.ok, retry.message);
  assert.equal(retry.taskPath, second);
});

test("012 отключение повтора проверяет оба каталога и сохраняет соседнюю сессию", async (t) => {
  const { ordinary, occupiedOrdinaryInWork } = editSessions;
  const { props, controls, request, vault, groups } = await openEditSessions(t);
  assert.ok((await props().onRenameTask(request({ isRecurring: true, sessionCount: 2 }))).ok);
  const collision = await vault.create(occupiedOrdinaryInWork, foreignMarkdown);
  const before = controls.markdown;
  const blocked = await props().onRenameTask(request({ isRecurring: false }));
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, editSessions.occupiedMessage);
  assert.equal(blocked.pending, undefined);
  assert.equal(controls.markdown, before);
  assert.equal(await vault.read(collision), foreignMarkdown);
  const title = editSessions.alternativeTitle;
  const converted = await props().onRenameTask(request({ isRecurring: false, title }));
  assert.ok(converted.ok, converted.message);
  assert.notEqual(converted.taskPath, ordinary);
  const [project] = groups().filter(({ kind }) => kind === "project");
  assert.equal(project.tasks[0].id, originalId);
  assert.equal(project.tasks[0].title, title);
  assert.equal(project.tasks[0].isRecurring, undefined);
  assert.equal(project.tasks[1].notePath, second);
  assert.equal(project.tasks[1].isRecurring, true);
});

test("012 при снятии повтора служебный номер исчезает, а введённый год сохраняется", async (t) => {
  const { ordinary, nameWithYear, pathWithYear } = editSessions;
  for (const isRenamed of [false, true]) {
    const { props, request, selected } = await openEditSessions(t);
    const enabled = await props().onRenameTask(request({ isRecurring: true, sessionCount: 1 }));
    assert.ok(enabled.ok, enabled.message);
    const title = isRenamed ? nameWithYear : selected().title;
    const result = await props().onRenameTask(request({ isRecurring: false, title }));
    assert.ok(result.ok, result.message);
    assert.equal(result.taskPath, isRenamed ? pathWithYear : ordinary);
    assert.equal(selected().isRecurring, undefined);
  }
});

test("012 повтор после отказа между двумя дополнительными файлами сохраняет их ID и ссылки исходника", async (t) => {
  const { vault, controls, props, request, groups, note } = await openEditSessions(t);
  const { adapter } = vault;
  const copy = adapter.copy.bind(adapter);
  adapter.copy = async (from, to) => {
    if (to === third) throw new Error(editSessions.sourceFailure);
    return copy(from, to);
  };
  const draft = request({ isRecurring: true, sessionCount: 3 });
  const { pending, latestSourceMarkdown } = await props().onRenameTask(draft);
  assert.ok(pending);
  assert.equal(controls.taskMarkdown, editSessions.originalMarkdown);
  const saved = vault.getFileByPath(second);
  assert.ok(saved);
  assert.equal(vault.getFileByPath(third), null);
  adapter.copy = copy;
  const retry = await props().onRenameTask({ ...draft, pending, sourceMarkdown: latestSourceMarkdown });
  assert.ok(retry.ok, retry.message);
  assert.equal(vault.getFileByPath(second), saved);
  assert.ok((await vault.read(note)).endsWith(body));
  const ids = groups().flatMap(({ tasks }) => tasks.map(({ id }) => id));
  for (const { id } of [draft.task, ...pending.notes])
    assert.equal(ids.filter((current) => current === id).length, 1);
});

test("012 повтор сохраняет внешнюю правку заметки после ошибки записи свойства", async (t) => {
  const { externallyAddedText } = editSessions;
  const { props, controls, vault, note, request } = await openEditSessions(t);
  const initial = request({ isRecurring: true, sessionCount: 1 });
  controls.afterFrontmatter = () => {
    controls.afterFrontmatter = undefined;
    controls.taskMarkdown += externallyAddedText;
    note.stat.mtime++;
    throw new Error(editSessions.sourceFailure);
  };
  const partial = await props().onRenameTask(initial);
  assert.equal(partial.ok, false);
  assert.ok(partial.pending);
  assert.ok((await vault.read(note)).endsWith(externallyAddedText));
  const result = await props().onRenameTask({ ...initial, pending: partial.pending, sourceMarkdown: partial.latestSourceMarkdown });
  assert.ok(result.ok, result.message);
  assert.equal(note.path, first);
  assert.match(await vault.read(note), recurringProperty);
  assert.ok((await vault.read(note)).endsWith(externallyAddedText));
});

test("012 повтор останавливается, если прежнюю ссылку заняла чужая задача", async (t) => {
  const { props, controls, vault, note, request } = await openEditSessions(t);
  const initial = request({ isRecurring: true, sessionCount: 2 });
  controls.beforeProcess = async () => {
    controls.beforeProcess = undefined;
    await vault.create(original, foreignMarkdown);
    throw new Error(editSessions.sourceFailure);
  };
  const partial = await props().onRenameTask(initial);
  assert.equal(partial.ok, false);
  assert.ok(partial.pending);
  assert.equal(note.path, first);
  const retry = await props().onRenameTask({ ...initial, pending: partial.pending, sourceMarkdown: partial.latestSourceMarkdown });
  assert.equal(retry.ok, false);
  assert.equal(note.path, first);
  assert.equal(await vault.read(vault.getFileByPath(original)), foreignMarkdown);
  assert.equal(controls.markdown, editSessions.initial);
});

test("012 редактор обнаруживает исчезновение исходной строки после успешного ответа записи", async (t) => {
  const { props, controls, vault, note, request } = await openEditSessions(t);
  const process = vault.process.bind(vault);
  vault.process = async (file, callback) => {
    const saved = await process(file, callback);
    if (file.path === props().state.document.sourcePath) controls.markdown = editSessions.removeFirstRow(saved);
    return saved;
  };
  const result = await props().onRenameTask(request({ isRecurring: true, sessionCount: 2 }));
  assert.equal(result.ok, false);
  assert.ok(result.pending);
  assert.equal(note.path, first);
  assert.equal(result.latestSourceMarkdown, controls.markdown);
  assert.equal(editSessions.removeFirstRow(controls.markdown), controls.markdown);
});

test("012 редактор подтверждает сохранённую серию, когда запись списка успела примениться перед отказом", async (t) => {
  const { props, controls, groups, request } = await openEditSessions(t);
  controls.afterSourceWrite = () => {
    controls.afterSourceWrite = undefined;
    throw new Error(editSessions.sourceFailure);
  };
  const result = await props().onRenameTask(request({ isRecurring: true, sessionCount: 2 }));
  assert.ok(result.ok, result.message);
  const [project] = groups().filter(({ kind }) => kind === "project");
  assert.deepEqual(Array.from(project.tasks, ({ notePath }) => notePath), [first, second]);
});
