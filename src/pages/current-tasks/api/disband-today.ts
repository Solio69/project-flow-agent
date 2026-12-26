import type { App, TFile } from "obsidian";
import { resolveLink } from "../../../shared/api/obsidian";
import { SPACE } from "../../../shared/lib";
import { filenameAt } from "../../../shared/lib/note-path";
import type { TasksSnapshot } from "../model/linked-tasks";
import { TASK_CREATE_COPY } from "../model/task-create";
import { isEditableTask, readEditableList, TASK_EDIT_COPY, TaskEditError, type EditableTask } from "../model/task-edit";
import { isTodayGroup } from "../model/task-group";
import { DISBAND_TODAY_COPY, returnTodayRows, TASK_MOVE_COPY } from "../model/task-move";
import { projectFolder } from "../model/project-folder";
import { resolveProjectInbox } from "./resolve-project-folder";
import { assertCurrentSource, requireSource } from "./source-note";
import { activeTaskPath, assertSessionDestination } from "./active-task-path";
import { captureTaskLinkChanges, isLinkToTaskPath } from "./task-file-move-links";
import { verifyTaskNote } from "./task-note-id";

const { conflict, duplicateTask, taskChanged } = TASK_EDIT_COPY;
const { occupiedPath } = TASK_CREATE_COPY;
const { todaySection, projectSection } = TASK_MOVE_COPY;
const { failed, partial } = DISBAND_TODAY_COPY;

type PlannedReturn = {
  task: EditableTask;
  projectLine: number;
  file: TFile;
  destination: string;
  assertUnchanged: () => void;
};

async function assertFreePath({ vault }: App, path: string) {
  if (await vault.adapter.exists(path, false) || vault.getAbstractFileByPath(path))
    throw new TaskEditError(occupiedPath);
}

function isFileAt({ vault }: App, file: TFile, path: string) {
  return file.path === path && vault.getFileByPath(path) === file;
}

export async function disbandToday(app: App, snapshot: TasksSnapshot) {
  const { groups, sourcePath, sourceMarkdown } = snapshot;
  const { fileManager, vault } = app;
  const [today, duplicate] = groups.filter(isTodayGroup);
  if (!today || duplicate) throw new TaskEditError(todaySection);
  const { tasks } = today;
  const source = requireSource(app, sourcePath);
  const projects = groups.filter((group) => !isTodayGroup(group));
  const allTasks = groups.flatMap(({ tasks }) => tasks);
  const inboxes = new Map<string, ReturnType<typeof resolveProjectInbox>>();
  const projectFiles = new Map<string, { link: string; file: TFile }>();
  const planned: PlannedReturn[] = [];
  const reservedByProject = new Map<string, Set<string>>();

  for (const task of tasks) {
    if (!isEditableTask(task)) throw new TaskEditError(taskChanged);
    const { id, notePath, link, completed } = task;
    const [existing, repeated] = allTasks.filter((row) => row.id === id || row.notePath === notePath);
    if (repeated || existing !== task) throw new TaskEditError(duplicateTask);
    const owner = projectFolder(notePath, sourcePath);
    const [project, other] = projects.filter(({ notePath: path }) => path && projectFolder(path, sourcePath) === owner);
    const projectPath = project?.notePath;
    const projectLink = project?.link;
    if (!owner || !project || !projectPath || !projectLink || other) throw new TaskEditError(projectSection);
    const { file: currentProject } = resolveLink(app, sourcePath, projectLink);
    if (currentProject?.path !== projectPath || vault.getFileByPath(projectPath) !== currentProject)
      throw new TaskEditError(projectSection);
    projectFiles.set(projectPath, { link: projectLink, file: currentProject });
    const { file, assertUnchanged } = await verifyTaskNote(vault, notePath, id, taskChanged);
    if (resolveLink(app, sourcePath, link).file !== file) throw new TaskEditError(taskChanged);
    let destination = notePath;
    if (!completed) {
      const inbox = inboxes.get(projectPath) ?? resolveProjectInbox(app, snapshot, projectPath);
      inboxes.set(projectPath, inbox);
      const { inboxPath } = inbox;
      const reservedFilenames = reservedByProject.get(projectPath) ?? new Set<string>();
      destination = await activeTaskPath(vault, inboxPath, task, { reservedFilenames });
      reservedFilenames.add(filenameAt(destination));
      reservedByProject.set(projectPath, reservedFilenames);
    }
    planned.push({ task, projectLine: project.line, file, destination, assertUnchanged });
  }

  const moving = planned.filter(({ task, destination }) => task.notePath !== destination);
  const destinations = new Set(moving.map(({ destination }) => destination.toLowerCase()));
  if (destinations.size !== moving.length) throw new TaskEditError(occupiedPath);
  await Promise.all(moving.map(({ destination }) => assertFreePath(app, destination)));
  if (await vault.read(source) !== sourceMarkdown) throw new TaskEditError(conflict);

  function editList(markdown: string) {
    return returnTodayRows(markdown, planned.map(({ task, projectLine, destination }) => ({
      line: task.line,
      projectLine,
      taskPath: destination === task.notePath ? undefined : destination,
    })));
  }

  function assertCurrent() {
    assertCurrentSource(app, source, sourcePath);
    for (const inbox of inboxes.values()) inbox.assertCurrent();
    for (const [path, { link, file }] of projectFiles) {
      if (!isFileAt(app, file, path) || resolveLink(app, sourcePath, link).file !== file)
        throw new TaskEditError(projectSection);
    }
  }

  async function verifyFile(entry: PlannedReturn, path: string) {
    const { file, task: { id } } = entry;
    const { file: current, assertUnchanged } = await verifyTaskNote(vault, path, id, taskChanged);
    if (current !== file) throw new TaskEditError(taskChanged);
    return assertUnchanged;
  }

  let nextMarkdown = editList(sourceMarkdown);
  if (!planned.length) return;
  assertCurrent();
  for (const entry of planned) entry.assertUnchanged();
  const hasOnlyLinkChanges = captureTaskLinkChanges(app, sourcePath, sourceMarkdown, new Set(moving.map(({ file }) => file)));
  const attempted: PlannedReturn[] = [];
  try {
    for (const entry of moving) {
      const { destination, file, task: { notePath } } = entry;
      await assertFreePath(app, destination);
      const assertFile = await verifyFile(entry, notePath);
      if (entry.task.isRecurring) await assertSessionDestination(vault, destination, notePath);
      assertCurrent();
      assertFile();
      if (vault.getAbstractFileByPath(destination)) throw new TaskEditError(occupiedPath);
      attempted.push(entry);
      await fileManager.renameFile(file, destination);
      if (!isFileAt(app, file, destination)) throw new TaskEditError(taskChanged);
    }
    const assertFiles = await Promise.all(planned.map((entry) => verifyFile(entry, entry.destination)));
    const saved = await vault.process(source, (current) => {
      assertCurrent();
      for (const assertFile of assertFiles) assertFile();
      const hasUpdatedLinks = current !== sourceMarkdown;
      if (hasUpdatedLinks && !hasOnlyLinkChanges(current)) throw new TaskEditError(conflict);
      const latestRows = hasUpdatedLinks ? readEditableList(current).groups.find(isTodayGroup)?.tasks : tasks;
      if (latestRows?.length !== planned.length) throw new TaskEditError(conflict);
      for (const [index, { destination, file, task: { link, notePath } }] of planned.entries())
        if (!matchesRow(file, latestRows[index].link, link, notePath !== destination)) throw new TaskEditError(taskChanged);
      if (hasUpdatedLinks) nextMarkdown = editList(current);
      return nextMarkdown;
    });
    if (saved !== nextMarkdown) throw new TaskEditError(conflict);
  } catch (error) {
    await restoreMoves(error);
  }

  function matchesRow(file: TFile, candidate: string | undefined, originalLink: string, hasMoved: boolean) {
    if (!candidate) return false;
    const { file: linked } = resolveLink(app, sourcePath, candidate);
    if (linked) return linked === file;
    return hasMoved && (candidate === originalLink || isLinkToTaskPath(candidate, file.path));
  }

  async function restoreMoves(error: unknown) {
    let current: string | undefined;
    try {
      const contents = await vault.read(source);
      assertCurrentSource(app, source, sourcePath);
      current = contents;
    } catch {
      //TODO: При недоступном источнике нельзя подтвердить расположение строки задачи.
    }
    if (current === nextMarkdown && planned.every(({ file, destination }) => isFileAt(app, file, destination)))
      return;

    const unrestored: string[] = [];
    for (const entry of attempted.reverse()) {
      const { file, destination, task: { notePath, link: originalLink } } = entry;
      if (isFileAt(app, file, notePath)) continue;
      try {
        if (current === undefined) throw new TaskEditError(failed);
        await assertFreePath(app, notePath);
        const assertFile = await verifyFile(entry, destination);
        const now = await vault.read(source);
        assertCurrentSource(app, source, sourcePath);
        const [origin, duplicateOrigin] = readEditableList(now).groups.filter(isTodayGroup);
        const matches = origin?.tasks.filter(({ link }) => matchesRow(file, link, originalLink, true));
        if (duplicateOrigin || matches?.length !== 1) throw new TaskEditError(conflict);
        assertFile();
        if (vault.getAbstractFileByPath(notePath)) throw new TaskEditError(occupiedPath);
        await fileManager.renameFile(file, notePath);
        if (!isFileAt(app, file, notePath)) throw new TaskEditError(failed);
      } catch {
        unrestored.push(file.path);
      }
    }
    if (unrestored.length) throw new TaskEditError(unrestored.map(partial).join(SPACE));
    throw error;
  }
}
