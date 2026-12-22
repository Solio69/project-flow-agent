import type { App, TFile } from "obsidian";
import { resolveLink } from "../../../shared/api/obsidian";
import { isString } from "../../../shared/lib";
import { MARKDOWN_EXTENSION_PATTERN, noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../shared/lib/note-path";
import type { LinkedTaskGroup, TasksSnapshot } from "../model/linked-tasks";
import { projectFolder } from "../model/project-folder";
import { PROJECT_ARCHIVE } from "../model/task-archive";
import {
  completeTodayRow, COMPLETED_FOLDER_SUFFIX, GENERATED_COMPLETION_ALIAS, INVALID_COMPLETION_ALIAS,
  INVALID_COMPLETION_FILENAME, INVALID_COMPLETION_ORIGIN_SEGMENT,
  TASK_COMPLETION_COPY, updateCompletionMark,
} from "../model/task-completion";
import { PROJECT_INBOX, TASK_CREATE_COPY, taskFilename } from "../model/task-create";
import { assertTaskLinkPath, TASK_EDIT_COPY, taskRowHasAlias, TaskEditError, type EditableTask } from "../model/task-edit";
import { isTodayGroup } from "../model/task-group";
import { moveTaskRow, PROJECT_WORK, TASK_MOVE_COPY } from "../model/task-move";
import { localToday } from "../model/task-period";
import { reorderTaskRow } from "../model/task-reorder";
import { assertCurrentSource, requireSource } from "./source-note";
import { resolveProjectFolder } from "./resolve-project-folder";
import { moveTaskFileAndUpdateList, taskFilePathIn } from "./task-file-move";
import { prepareCompletionProperties, readCompletionProperties, withCompletionRollback, writeCompletionProperties } from "./task-completion-properties";
import { readTaskId, verifyTaskNote } from "./task-note-id";
import { completedTaskIdAt, ensureCompletedFolder } from "./completed-folder";

const { conflict, taskChanged, duplicateTask } = TASK_EDIT_COPY;
const { activeTaskRequired, projectSection, todaySection, workMissing, failed, partial } = TASK_MOVE_COPY;
const { inboxMissing } = TASK_CREATE_COPY;
const {
  projectMissing: completionProjectMissing, originMissing, folderMissing, failed: completionFailed,
  partial: completionPartial, cleanupFailed,
} = TASK_COMPLETION_COPY;

function completionOrigin(origin: unknown) {
  if (!isString(origin)) throw new TaskEditError(originMissing);
  if (!origin) return origin;
  const parts = origin.split(VAULT_PATH_SEPARATOR);
  const isInvalidPath = parts.some((part) => !part || INVALID_COMPLETION_ORIGIN_SEGMENT.test(part));
  if (isInvalidPath || parts[0].toLowerCase() === PROJECT_ARCHIVE) throw new TaskEditError(originMissing);
  return origin;
}

function originalCompletionName(name: unknown) {
  if (!isString(name) || !MARKDOWN_EXTENSION_PATTERN.test(name) || INVALID_COMPLETION_FILENAME.test(name))
    throw new TaskEditError(originMissing);
  assertTaskLinkPath(name);
  return name;
}

export async function setTaskCompletion(
  app: App,
  snapshot: TasksSnapshot,
  task: EditableTask,
  isCompleting: boolean,
) {
  const { id, notePath, title, line, completed: isCompleted } = task;
  if (isCompleted === isCompleting) return;
  const { vault } = app;
  const { groups, sourcePath, sourceMarkdown } = snapshot;
  const isCompletingToday = isCompleting && groups.some((group) => isTodayGroup(group) && group.tasks.includes(task));
  const destinationProject = isCompletingToday
    ? findProjectGroup(groups, sourcePath, notePath, ({ notePath: path }) => path)
    : undefined;
  const destinationFile = destinationProject && resolveMoveProject(app, snapshot, notePath, destinationProject);
  const date = isCompleting ? localToday() : undefined;
  const project = projectFolder(notePath, sourcePath);
  const currentFolder = vaultParentPath(notePath);
  const sourceFolder = vaultParentPath(sourcePath);
  const projectPath = sourceFolder && project ? `${sourceFolder}${VAULT_PATH_SEPARATOR}${project}` : project;
  const archive = projectPath && `${projectPath}${VAULT_PATH_SEPARATOR}${PROJECT_ARCHIVE}`;
  const isArchived = archive && currentFolder
    ? currentFolder === archive || currentFolder.startsWith(`${archive}${VAULT_PATH_SEPARATOR}`)
    : false;
  const { file, assertUnchanged } = await verifyTaskNote(vault, notePath, id, taskChanged);
  const properties = await readCompletionProperties(app, file);
  assertUnchanged();
  let taskPath = notePath;

  if (!isCompleting && !isArchived) {
    await writeTaskEdit(app, snapshot, task, (markdown) => updateCompletionMark(markdown, task, false), assertUnchanged);
  } else {
    if (!projectPath || !archive || !currentFolder) throw new TaskEditError(completionProjectMissing);
    const origin = isArchived
      ? completionOrigin(properties.origin)
      : currentFolder.slice(projectPath.length + VAULT_PATH_SEPARATOR.length);
    const originFolder = origin ? `${projectPath}${VAULT_PATH_SEPARATOR}${origin}` : projectPath;
    const source = requireSource(app, sourcePath);
    const assertTaskEdit = await prepareTaskEdit(app, snapshot, task, true);
    if (await vault.read(source) !== sourceMarkdown) throw new TaskEditError(conflict);
    assertUnchanged();
    assertTaskEdit();
    const currentName = notePath.slice(currentFolder.length + VAULT_PATH_SEPARATOR.length);
    const isInCompletedFolder = currentFolder === `${projectPath}${COMPLETED_FOLDER_SUFFIX}`;
    if (isInCompletedFolder && completedTaskIdAt(notePath) !== id) throw new TaskEditError(taskChanged);
    const originalName = isInCompletedFolder ? originalCompletionName(properties.name) : currentName;
    if (INVALID_COMPLETION_ALIAS.test(title)) throw new TaskEditError(taskChanged);
    const targetName = isCompleting ? taskFilename(id) : originalName;
    const targetFolder = isCompleting ? await ensureCompletedFolder(vault, archive) : vault.getFolderByPath(originFolder);
    if (!targetFolder) throw new TaskEditError(folderMissing(originFolder));
    const { path: target } = targetFolder;
    taskPath = taskFilePathIn(target, targetName);
    const isAliasGenerated = isInCompletedFolder
      ? properties.aliasOrigin === GENERATED_COMPLETION_ALIAS
      : !taskRowHasAlias(sourceMarkdown, line);
    const aliasOrigin = isAliasGenerated ? GENERATED_COMPLETION_ALIAS : undefined;
    const isOriginalTitle = title === noteName(originalName);
    const restoredAlias = isAliasGenerated && isOriginalTitle ? null : undefined;
    const propertyUpdate = date
      ? prepareCompletionProperties(app, file, notePath, id, properties, { date, origin, name: originalName, title, aliasOrigin })
      : undefined;
    await withCompletionRollback(propertyUpdate, () =>
      moveTaskFileAndUpdateList(app, snapshot, task, {
        taskPath,
        source,
        isListUpdateOnly: taskPath === notePath,
        alias: isCompleting ? title : restoredAlias,
        restoreOnFailure: true,
        prepareFile: propertyUpdate?.write,
        assertCurrent: (isSelectedFileChanged) => {
          assertCurrentSource(app, source, sourcePath);
          if (destinationProject && resolveMoveProject(app, snapshot, notePath, destinationProject) !== destinationFile)
            throw new TaskEditError(projectSection);
          if (vault.getFolderByPath(target) !== targetFolder) throw new TaskEditError(folderMissing(target));
          if (!isSelectedFileChanged) assertUnchanged();
          assertTaskEdit(isSelectedFileChanged);
        },
        editList: (markdown, row) => destinationProject
          ? completeTodayRow(markdown, row, destinationProject.line)
          : updateCompletionMark(markdown, row, isCompleting),
        failedMessage: completionFailed,
        partialError: (path) => new TaskEditError(completionPartial(path)),
      }),
    );
  }
  if (isCompleting) return;
  try {
    await writeCompletionProperties(app, file, taskPath, id, properties);
  } catch {
    throw new TaskEditError(cleanupFailed(taskPath));
  }
}

export async function reorderCurrentTask(app: App, snapshot: TasksSnapshot, task: EditableTask, destinationLine: number) {
  if (task.line === destinationLine) return;
  await writeTaskEdit(app, snapshot, task, (markdown) => reorderTaskRow(markdown, task, destinationLine));
}

function findProjectGroup(
  groups: readonly LinkedTaskGroup[],
  sourcePath: string,
  taskPath: string,
  pathOf: (group: LinkedTaskGroup) => string | undefined,
) {
  const folder = projectFolder(taskPath, sourcePath);
  if (!folder) throw new TaskEditError(projectSection);

  const matches = groups.filter((group) => {
    const path = pathOf(group);
    return path && projectFolder(path, sourcePath) === folder;
  });
  const [project] = matches;
  if (matches.length !== 1) throw new TaskEditError(projectSection);
  return project;
}

function resolveMoveProject(app: App, { sourcePath, groups }: TasksSnapshot, taskPath: string, project: LinkedTaskGroup): TFile {
  const files = new Map<LinkedTaskGroup, TFile>();
  for (const group of groups) {
    const { link } = group;
    if (!link) continue;
    const { file } = resolveLink(app, sourcePath, link);
    if (file) files.set(group, file);
  }

  const currentProject = findProjectGroup(groups, sourcePath, taskPath, (group) => files.get(group)?.path);
  const { notePath } = project;
  const file = files.get(project);
  if (currentProject !== project || !file || file.path !== notePath) throw new TaskEditError(projectSection);
  return file;
}

export async function moveCurrentTask(app: App, snapshot: TasksSnapshot, task: EditableTask) {
  const { groups, sourcePath } = snapshot;
  const { completed, notePath } = task;
  if (completed) throw new TaskEditError(activeTaskRequired);

  const origin = groups.find(({ tasks }) => tasks.includes(task));
  if (!origin) throw new TaskEditError(conflict);
  const todayGroups = groups.filter(isTodayGroup);
  if (todayGroups.length !== 1) throw new TaskEditError(todaySection);
  const [today] = todayGroups;

  const project = findProjectGroup(groups, sourcePath, notePath, ({ notePath: path }) => path);
  if (origin !== today && origin !== project) throw new TaskEditError(projectSection);

  const isMovingToToday = origin !== today;
  const destination = isMovingToToday ? today : project;
  const { notePath: projectPath } = project;
  if (!projectPath) throw new TaskEditError(projectSection);
  const { line: headingLine, tasks: destinationTasks } = destination;
  let afterLine = headingLine;
  if (isMovingToToday) {
    let lastActive: number | undefined;
    let lastFromProject: number | undefined;
    for (const { completed: done, line, projectPath: rowProjectPath } of destinationTasks) {
      if (done) continue;
      lastActive = line;
      if (rowProjectPath === projectPath) lastFromProject = line;
    }
    afterLine = lastFromProject ?? lastActive ?? headingLine;
  }

  const folderName = isMovingToToday ? PROJECT_WORK : PROJECT_INBOX;
  const missingFolder = isMovingToToday ? workMissing : inboxMissing;
  const projectFile = resolveMoveProject(app, snapshot, notePath, project);
  const { folderPath, source, assertCurrent } = resolveProjectFolder(app, snapshot, projectPath, folderName, missingFolder);
  const taskPath = taskFilePathIn(folderPath, notePath);
  const assertTaskEdit = await prepareTaskEdit(app, snapshot, task, true);
  await moveTaskFileAndUpdateList(app, snapshot, task, {
    source,
    taskPath,
    isListUpdateOnly: notePath === taskPath,
    restoreOnFailure: true,
    assertCurrent: (hasMoved) => {
      if (resolveMoveProject(app, snapshot, notePath, project) !== projectFile)
        throw new TaskEditError(projectSection);
      assertCurrent();
      assertTaskEdit(hasMoved);
    },
    editList: (markdown, row) => moveTaskRow(markdown, row, { headingLine, afterLine }),
    failedMessage: failed,
    partialError: (path) => new TaskEditError(partial(path)),
  });
}

async function writeTaskEdit(
  app: App,
  snapshot: TasksSnapshot,
  task: EditableTask,
  edit: (markdown: string) => string,
  assertExpectedFile?: () => void,
) {
  const { vault } = app;
  const { sourcePath, sourceMarkdown } = snapshot;
  const source = requireSource(app, sourcePath);
  const nextMarkdown = edit(sourceMarkdown);
  const assertTaskEdit = await prepareTaskEdit(app, snapshot, task);
  const saved = await vault.process(source, (current) => {
    assertCurrentSource(app, source, sourcePath);
    assertExpectedFile?.();
    assertTaskEdit();
    if (current === nextMarkdown) return current;
    if (current !== sourceMarkdown) throw new TaskEditError(conflict);
    return nextMarkdown;
  });
  if (saved !== nextMarkdown) throw new TaskEditError(conflict);
}

async function prepareTaskEdit(app: App, snapshot: TasksSnapshot, task: EditableTask, isMovingFile = false) {
  const { vault } = app;
  const { sourcePath, groups } = snapshot;
  const { id, notePath, link } = task;
  const tasks = groups.flatMap((group) => group.tasks);
  if (!tasks.includes(task)) throw new TaskEditError(conflict);

  const filesByLink = new Map<string, TFile | null>();
  for (const { link: rowLink, notePath: rowPath } of tasks) {
    if (!rowLink) continue;
    const file = filesByLink.has(rowLink)
      ? filesByLink.get(rowLink) ?? null
      : resolveLink(app, sourcePath, rowLink).file;
    if (isMovingFile && file?.path !== rowPath) throw new TaskEditError(taskChanged);
    filesByLink.set(rowLink, file);
  }
  const selectedFile = filesByLink.get(link);
  if (!selectedFile || selectedFile.path !== notePath)
    throw new TaskEditError(taskChanged);

  const files = [...new Set(filesByLink.values())].filter(
    (file) => file !== null,
  );
  const versions = await Promise.all(
    files.map(async (file) => {
      const {
        path,
        stat: { mtime, size },
      } = file;
      const id = await readTaskId(vault, file);
      return { file, path, mtime, size, id };
    }),
  );
  const ids = new Map(versions.map(({ file, id }) => [file, id]));
  if (ids.get(selectedFile) !== id) throw new TaskEditError(taskChanged);

  const matchingRows = tasks.filter(({ link: rowLink }) => {
    if (!rowLink) return false;
    const file = filesByLink.get(rowLink);
    return file && (file === selectedFile || ids.get(file) === id);
  });
  if (matchingRows.length > 1) throw new TaskEditError(duplicateTask);

  return (hasMoved = false) => {
    for (const [rowLink, expectedFile] of filesByLink) {
      if (hasMoved && expectedFile === selectedFile) continue;
      const { file } = resolveLink(app, sourcePath, rowLink);
      if (file !== expectedFile) throw new TaskEditError(taskChanged);
    }
    for (const { file, path, mtime, size } of versions) {
      if (hasMoved && file === selectedFile) continue;
      const {
        path: currentPath,
        stat: { mtime: currentMtime, size: currentSize },
      } = file;
      const sameFile =
        currentPath === path && vault.getFileByPath(path) === file;
      if (!sameFile || currentMtime !== mtime || currentSize !== size)
        throw new TaskEditError(taskChanged);
    }
  };
}
