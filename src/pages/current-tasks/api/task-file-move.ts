import type { App, TFile } from "obsidian";
import { resolveLink } from "../../../shared/api/obsidian";
import { MARKDOWN_EXTENSION_PATTERN } from "../../../shared/lib/note-path";
import { assertSessionDestination } from "./active-task-path";
import type { TasksSnapshot } from "../model/linked-tasks";
import { TASK_CREATE_COPY } from "../model/task-create";
import {
  isTaskLinkAliased, readEditableList, rewriteTaskLink, TASK_EDIT_COPY, TaskEditError, type EditableTask, type TaskRow,
} from "../model/task-edit";
import { assertCurrentSource } from "./source-note";
import { captureTaskLinkChanges, isLinkToTaskPath, matchesTaskFile } from "./task-file-move-links";
import { readTaskId } from "./task-note-id";
import { matchesCompletedTaskId } from "./completed-folder";

const { conflict, duplicateTask, taskChanged } = TASK_EDIT_COPY;
const { occupiedPath } = TASK_CREATE_COPY;

type FileMovePlan = {
  taskPath: string;
  source: TFile;
  assertCurrent: (isSelectedFileChanged?: boolean) => void;
  isListUpdateOnly: boolean;
  isPathReused?: boolean;
  isMissingRowAllowed?: boolean;
  restoreOnFailure?: boolean;
  prepareFile?: () => Promise<() => void>;
  verifyBeforeChange?: () => Promise<void>;
  isPreviousLinkCandidate?: (link: string) => boolean;
  completionId?: string | null;
  editList?: (markdown: string, task: TaskRow) => string;
  failedMessage: string;
  partialError: (taskPath: string) => TaskEditError;
};

function isExpectedTaskLink(link: string, originalLink: string, path: string) {
  return link === originalLink || isLinkToTaskPath(link, path);
}

function rowAfterFileMove(
  app: App,
  sourcePath: string,
  current: string,
  original: TaskRow,
  file: TFile,
  isListChanged: boolean,
) {
  const { line, link: originalLink } = original;
  const link = isListChanged
    ? readEditableList(current).groups.flatMap(({ tasks }) => tasks).find(({ line: rowLine }) => rowLine === line)?.link
    : originalLink;
  if (!link) throw new TaskEditError(conflict);
  const { file: linked } = resolveLink(app, sourcePath, link);
  const isLinkedToAnotherFile = Boolean(linked) && linked !== file;
  const isExpectedLink = isExpectedTaskLink(link, originalLink, file.path);
  const isUnexpectedUnresolvedLink = !linked && !isExpectedLink;
  if (isLinkedToAnotherFile || isUnexpectedUnresolvedLink) throw new TaskEditError(conflict);
  return { line, link };
}

function isTaskStillInOriginalGroup(
  snapshot: TasksSnapshot, row: TaskRow, current: string, isTaskLink: (link: string) => boolean,
) {
  const { groups } = snapshot;
  const original = groups.find(({ tasks }) => tasks.some(({ line, link }) => line === row.line && link === row.link));
  if (!original) return false;
  const { groups: currentGroups } = readEditableList(current);
  const candidates = currentGroups.flatMap((group) => group.tasks
    .filter(({ link }) => link && isTaskLink(link))
    .map(() => group));
  const [group] = candidates;
  return candidates.length === 1 && group.kind === original.kind && group.link === original.link;
}

export async function moveTaskFileAndUpdateList(
  app: App,
  snapshot: TasksSnapshot,
  { id, notePath, link: originalLink, isRecurring }: Omit<EditableTask, "id"> & { id?: string },
  {
    taskPath, source, assertCurrent, isListUpdateOnly, isPathReused, isMissingRowAllowed = false, restoreOnFailure = false,
    prepareFile, verifyBeforeChange, isPreviousLinkCandidate, completionId, editList, failedMessage, partialError,
  }: FileMovePlan,
) {
  const { sourcePath, sourceMarkdown, groups } = snapshot;
  const { vault, fileManager } = app;
  const rename = isPathReused ? vault.rename.bind(vault) : fileManager.renameFile.bind(fileManager);
  const currentPath = isListUpdateOnly ? taskPath : notePath;
  const file = vault.getFileByPath(currentPath);
  if (!file || !MARKDOWN_EXTENSION_PATTERN.test(currentPath) ||
      !matchesCompletedTaskId(currentPath, id) || !matchesCompletedTaskId(taskPath, id)) throw new TaskEditError(taskChanged);
  const rows = groups.flatMap(({ tasks }) => tasks).filter(({ id: rowId, notePath: rowPath, link }) => {
    const isKnownRow = (id !== undefined && rowId === id) || rowPath === currentPath;
    const isExpectedLinkAfterMove = isListUpdateOnly && Boolean(link && isExpectedTaskLink(link, originalLink, taskPath));
    return isKnownRow || isExpectedLinkAfterMove;
  });
  const [selected, duplicate] = rows;
  if (duplicate) throw new TaskEditError(duplicateTask);
  const row = selected?.link ? { line: selected.line, link: selected.link } : undefined;
  const isMissingRowAccepted = isListUpdateOnly && isMissingRowAllowed;
  if (!row && !isMissingRowAccepted) throw new TaskEditError(taskChanged);

  const { stat: { mtime, size } } = file;
  if (await readTaskId(vault, file) !== id) throw new TaskEditError(taskChanged);
  if (!isListUpdateOnly && await vault.adapter.exists(taskPath, false)) throw new TaskEditError(occupiedPath);
  if (await vault.read(source) !== sourceMarkdown) throw new TaskEditError(conflict);
  assertCurrent();
  const { path: verifiedPath, stat: { mtime: verifiedMtime, size: verifiedSize } } = file;
  if (verifiedPath !== currentPath || vault.getFileByPath(currentPath) !== file ||
      verifiedMtime !== mtime || verifiedSize !== size)
    throw new TaskEditError(taskChanged);
  if (!row) return taskPath;

  const { link } = row;
  const { file: linked } = resolveLink(app, sourcePath, link);
  const isExpectedUnresolvedLink = isListUpdateOnly && !linked && isExpectedTaskLink(link, originalLink, taskPath);
  if (linked !== file && !isExpectedUnresolvedLink) throw new TaskEditError(taskChanged);
  if (!isListUpdateOnly && vault.getAbstractFileByPath(taskPath)) throw new TaskEditError(occupiedPath);
  const prepared = rewriteTaskLink(sourceMarkdown, row, taskPath, completionId);
  const hasOnlyTaskLinkChanges = captureTaskLinkChanges(app, sourcePath, sourceMarkdown, new Set([file]), isPreviousLinkCandidate);
  const referenceMatchesFile = (link: string) => matchesTaskFile(app, sourcePath, link, file);
  const isAtPath = (path: string) => file.path === path && vault.getFileByPath(path) === file;
  let nextMarkdown = editList?.(prepared.markdown, prepared.task) ?? prepared.markdown;
  let versionBeforeMove = { mtime, size };

  try {
    const isMovingSession = isRecurring && !isListUpdateOnly;
    if (verifyBeforeChange || isMovingSession) {
      if (isMovingSession) await assertSessionDestination(vault, taskPath, currentPath);
      if (verifyBeforeChange) await verifyBeforeChange();
      assertCurrent();
      if (!isAtPath(currentPath) || file.stat.mtime !== mtime || file.stat.size !== size)
        throw new TaskEditError(taskChanged);
    }
    if (prepareFile) {
      const assertPreparedFile = await prepareFile();
      versionBeforeMove = { mtime: file.stat.mtime, size: file.stat.size };
      if (!isListUpdateOnly && await vault.adapter.exists(taskPath, false)) throw new TaskEditError(occupiedPath);
      if (await vault.read(source) !== sourceMarkdown) throw new TaskEditError(conflict);
      if (verifyBeforeChange) await verifyBeforeChange();
      assertCurrent(true);
      assertPreparedFile();
      const { file: preparedLink } = resolveLink(app, sourcePath, link);
      if (preparedLink !== file) throw new TaskEditError(taskChanged);
      if (!isListUpdateOnly && vault.getAbstractFileByPath(taskPath)) throw new TaskEditError(occupiedPath);
    }
    if (!isListUpdateOnly) await rename(file, taskPath);
    if (!isAtPath(taskPath)) throw new TaskEditError(failedMessage);
    const { stat: { mtime: movedMtime, size: movedSize } } = file;
    if (await readTaskId(vault, file) !== id) throw new TaskEditError(taskChanged);
    if (verifyBeforeChange) await verifyBeforeChange();

    if (!editList && completionId === undefined) {
      const current = await vault.read(source);
      assertCurrent(true);
      const isLinkUpdated = hasOnlyTaskLinkChanges(current) && !isTaskLinkAliased(current, row.line);
      if (isLinkUpdated && isAtPath(taskPath)) {
        const updated = rowAfterFileMove(app, sourcePath, current, row, file, current !== sourceMarkdown);
        if (resolveLink(app, sourcePath, updated.link).file === file) return taskPath;
      }
    }

    const saved = await vault.process(source, (current) => {
      assertCurrent(!isListUpdateOnly || Boolean(prepareFile));
      const { stat: { mtime: currentMtime, size: currentSize } } = file;
      if (!isAtPath(taskPath) || currentMtime !== movedMtime || currentSize !== movedSize)
        throw new TaskEditError(taskChanged);
      const isListChanged = current !== sourceMarkdown;
      if (isListChanged && !hasOnlyTaskLinkChanges(current)) throw new TaskEditError(conflict);
      const currentRow = rowAfterFileMove(app, sourcePath, current, row, file, isListChanged);
      if (isListChanged) {
        const { markdown, task } = rewriteTaskLink(current, currentRow, taskPath, completionId);
        nextMarkdown = editList?.(markdown, task) ?? markdown;
      }
      return nextMarkdown;
    });
    if (saved !== nextMarkdown) throw new TaskEditError(conflict);
    return taskPath;
  } catch (error) {
    if (isListUpdateOnly && restoreOnFailure) {
      if (isAtPath(taskPath) && await vault.read(source).catch(() => undefined) === nextMarkdown) return taskPath;
      throw error;
    }
    if (!isAtPath(taskPath)) {
      const { path } = file;
      if (restoreOnFailure && path !== notePath && isAtPath(path)) throw partialError(path);
      throw error;
    }
    if (!restoreOnFailure) throw partialError(taskPath);
    let isRestored = false;
    try {
      const isOccupied = await vault.adapter.exists(notePath, false);
      const current = await vault.read(source);
      assertCurrentSource(app, source, sourcePath);
      if (current === nextMarkdown && isAtPath(taskPath)) return taskPath;
      const isFileUnchanged = file.stat.mtime === versionBeforeMove.mtime && file.stat.size === versionBeforeMove.size;
      const isOriginalPathFree = !isOccupied && !vault.getAbstractFileByPath(notePath);
      const matchesOriginalRow = (link: string) => {
        const { file: linked } = resolveLink(app, sourcePath, link);
        if (linked) return linked === file;
        return isExpectedTaskLink(link, row.link, taskPath);
      };
      const isStillInSameList = isTaskStillInOriginalGroup(snapshot, row, current, matchesOriginalRow);
      if (isAtPath(taskPath) && isFileUnchanged && isOriginalPathFree && isStillInSameList) {
        await rename(file, notePath);
        const restoredMarkdown = await vault.read(source);
        assertCurrentSource(app, source, sourcePath);
        isRestored = isAtPath(notePath) && isTaskStillInOriginalGroup(snapshot, row, restoredMarkdown, referenceMatchesFile);
      }
    } catch {
      throw partialError(file.path);
    }
    if (isRestored) throw error;
    throw partialError(file.path);
  }
}
