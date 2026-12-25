import type { App } from "obsidian";
import {
  MARKDOWN_EXTENSION_PATTERN,
  noteName,
  VAULT_PATH_SEPARATOR,
  vaultParentPath,
} from "../../../shared/lib/note-path";
import { resolveLink } from "../../../shared/api/obsidian";
import { isInCompletedFolder } from "../model/task-completion";
import { taskFilename } from "../model/task-create";
import {
  assertWritableGroup, isEditableTask, readEditableList, TASK_EDIT_COPY, TaskEditError,
} from "../model/task-edit";
import { editableTaskTitle, RenameTaskSourceChanged, TASK_RENAME_COPY, type RenameTaskRequest } from "../model/task-rename";
import { completedTaskPath, matchesCompletedTaskId, originalCompletionName } from "./completed-folder";
import { numberedSessionFilename } from "./create-task/session-filename";
import { activeTaskPath } from "./active-task-path";
import { protectTaskHistory } from "./history-mutation-guard";
import { assertCurrentSource, requireSource } from "./source-note";
import { prepareCompletionProperties, readCompletionProperties, withCompletionRollback } from "./task-completion-properties";
import { moveTaskFileAndUpdateList } from "./task-file-move";
import type { TasksSnapshot } from "../model/linked-tasks";

const { duplicateTask, taskChanged } = TASK_EDIT_COPY;
const { caseOnly, failed, linksIncomplete } = TASK_RENAME_COPY;

function assertRenameCasing(original: string, destination: string) {
  if (original !== destination && original.toLowerCase() === destination.toLowerCase())
    throw new TaskEditError(caseOnly);
}

export async function renameCurrentTask(
  app: App,
  snapshot: TasksSnapshot,
  { task: { id, notePath }, title, sourceMarkdown: confirmedSource }: RenameTaskRequest,
) {
  const { sourcePath, sourceMarkdown, groups } = snapshot;
  if (confirmedSource !== sourceMarkdown) throw new RenameTaskSourceChanged(sourceMarkdown);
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
  const { link } = row;
  if (row.id !== id || row.notePath !== notePath || resolveLink(app, sourcePath, link).file !== file)
    throw new TaskEditError(taskChanged);
  const { diagnostics } = readEditableList(sourceMarkdown);
  assertWritableGroup(group, diagnostics);
  const historyGuard = await protectTaskHistory(app, snapshot, row);

  const input = editableTaskTitle(row, title);
  const filename = taskFilename(input);
  const parent = vaultParentPath(notePath);
  const isArchived = isInCompletedFolder(row);
  const currentSource = await vault.read(source);
  if (currentSource !== sourceMarkdown) throw new RenameTaskSourceChanged(currentSource);
  const properties = isArchived ? await readCompletionProperties(app, file) : undefined;
  const name = row.isRecurring && properties
    ? numberedSessionFilename(input, originalCompletionName(vault, row, properties.name))
    : filename;
  let taskPath: string;
  if (parent && isArchived)
    taskPath = await completedTaskPath(vault, parent, name, id, { isRecurring: row.isRecurring, excludePath: notePath });
  else if (parent && row.isRecurring) taskPath = await activeTaskPath(vault, parent, row, { title: input });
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
      restoreOnFailure: Boolean(isArchived || row.isRecurring),
      prepareFile: propertyUpdate?.write,
      verifyBeforeChange: historyGuard?.verifyCurrent,
      assertCurrent: () => {
        assertCurrentSource(app, source, sourcePath);
        historyGuard?.assertCurrent();
      },
      failedMessage: failed,
      partialError: (path) => new TaskEditError(linksIncomplete(path)),
    }),
  );
}
