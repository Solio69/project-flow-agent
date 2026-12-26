import type { App } from "obsidian";
import {
  MARKDOWN_EXTENSION_PATTERN,
  noteName,
  VAULT_PATH_SEPARATOR,
  vaultParentPath,
} from "../../../shared/lib/note-path";
import { resolveLink } from "../../../shared/api/obsidian";
import { isInCompletedFolder } from "../model/task-completion";
import { taskFilename, TASK_CREATE_COPY } from "../model/task-create";
import {
  assertWritableGroup, isEditableTask, readEditableList, TASK_EDIT_COPY, TaskEditError,
} from "../model/task-edit";
import { assertRenameCasing, editableTaskTitle, RenameTaskSourceChanged, TASK_RENAME_COPY, type RenameTaskRequest } from "../model/task-rename";
import { EDIT_SESSIONS_COPY } from "../model/task-rename/edit-sessions.constants";
import { completedTaskPath, matchesCompletedTaskId, originalCompletionName } from "./completed-folder";
import { numberedSessionFilename } from "./create-task/session-filename";
import { activeTaskPath } from "./active-task-path";
import { protectTaskHistory } from "./history-mutation-guard";
import { assertCurrentSource, requireSource } from "./source-note";
import { prepareCompletionProperties, readCompletionProperties, withCompletionRollback } from "./task-completion-properties";
import { moveTaskFileAndUpdateList } from "./task-file-move";
import { editTaskSessions } from "./edit-task-sessions";
import { readTaskProperties } from "./task-note-id";
import type { TasksSnapshot } from "../model/linked-tasks";

const { duplicateTask, taskChanged } = TASK_EDIT_COPY;
const { failed, linksIncomplete } = TASK_RENAME_COPY;

export async function renameCurrentTask(
  app: App,
  snapshot: TasksSnapshot,
  request: RenameTaskRequest,
) {
  const { task, title, sourceMarkdown: confirmedSource, isRecurring, sessionCount, pending } = request;
  const { id, notePath, completed: isInitiallyCompleted, isRecurring: isInitiallyRecurring } = task;
  const { sourcePath, sourceMarkdown, groups } = snapshot;
  if (confirmedSource !== sourceMarkdown) throw new RenameTaskSourceChanged(sourceMarkdown);
  if (pending) return editTaskSessions(app, snapshot, request);
  if (!matchesCompletedTaskId(notePath, id)) throw new TaskEditError(taskChanged);

  const { vault } = app;
  const source = requireSource(app, sourcePath);
  const matchingRows = groups.flatMap((group) => group.tasks
    .filter((row) => row.notePath === notePath || row.id === id)
    .map((row) => ({ group, row })));
  if (matchingRows.length > 1) throw new TaskEditError(duplicateTask);

  const [match] = matchingRows;
  const file = vault.getFileByPath(notePath);
  if (!match || !file || !MARKDOWN_EXTENSION_PATTERN.test(notePath)) throw new TaskEditError(taskChanged);
  const { group, row } = match;
  if (!isEditableTask(row)) throw new TaskEditError(taskChanged);
  const { link, isRecurring: isSession = false, completed: isCompleted } = row;
  if (row.id !== id || row.notePath !== notePath || resolveLink(app, sourcePath, link).file !== file)
    throw new TaskEditError(taskChanged);
  const { diagnostics } = readEditableList(sourceMarkdown);
  assertWritableGroup(group, diagnostics);
  const isStale = isInitiallyCompleted !== isCompleted || Boolean(isInitiallyRecurring) !== isSession;
  if (isStale) throw new TaskEditError(taskChanged);
  const isModeChanged = isRecurring !== undefined && isRecurring !== isSession;
  const isChangingSessions = isModeChanged || sessionCount !== undefined;
  if (isCompleted && isChangingSessions) throw new TaskEditError(EDIT_SESSIONS_COPY.completed);
  if (isModeChanged) return editTaskSessions(app, snapshot, request, { row, group, file });
  if (sessionCount !== undefined) throw new TaskEditError(TASK_CREATE_COPY.invalidSessionCount);
  const historyGuard = await protectTaskHistory(app, snapshot, row);
  const verifyBeforeChange = async () => {
    const properties = await readTaskProperties(vault, file);
    if (properties?.id !== id || Boolean(properties.isRecurring) !== isSession) throw new TaskEditError(taskChanged);
    await historyGuard?.verifyCurrent();
  };

  const input = editableTaskTitle(row, title);
  const filename = taskFilename(input);
  const parent = vaultParentPath(notePath);
  const isArchived = isInCompletedFolder(row);
  const currentSource = await vault.read(source);
  if (currentSource !== sourceMarkdown) throw new RenameTaskSourceChanged(currentSource);
  const properties = isArchived ? await readCompletionProperties(app, file) : undefined;
  const name = isSession && properties
    ? numberedSessionFilename(input, originalCompletionName(vault, row, properties.name))
    : filename;
  let taskPath: string;
  if (parent && isArchived)
    taskPath = await completedTaskPath(vault, parent, name, id, { isRecurring: isSession, excludePath: notePath });
  else if (parent && isSession) taskPath = await activeTaskPath(vault, parent, row, { title: input });
  else taskPath = parent ? `${parent}${VAULT_PATH_SEPARATOR}${name}` : name;

  assertRenameCasing(notePath, taskPath);
  const propertyUpdate = properties && prepareCompletionProperties(app, file, notePath, id, properties, {
    ...properties, name, title: noteName(name), aliasOrigin: undefined,
  });
  return withCompletionRollback(propertyUpdate, () =>
    moveTaskFileAndUpdateList(app, snapshot, row, {
      taskPath,
      source,
      completionId: isArchived ? id : undefined,
      isListUpdateOnly: taskPath === notePath,
      isPathReused: historyGuard?.isPathReused,
      restoreOnFailure: isArchived || isSession,
      prepareFile: propertyUpdate?.write,
      verifyBeforeChange,
      assertCurrent: () => {
        assertCurrentSource(app, source, sourcePath);
        historyGuard?.assertCurrent();
      },
      failedMessage: failed,
      partialError: (path) => new TaskEditError(linksIncomplete(path)),
    }),
  );
}
