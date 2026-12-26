import type { App, TFile } from "obsidian";
import { resolveLink } from "../../../../shared/api/obsidian";
import { TASK_ID_FIELD } from "../../model/current-tasks.constants";
import type { TasksSnapshot } from "../../model/linked-tasks";
import { TASK_RECURRING_FIELD } from "../../model/task-create";
import { assertWritableGroup, readEditableList, TASK_EDIT_COPY, TaskEditError, type EditableTask } from "../../model/task-edit";
import { isTodayGroup } from "../../model/task-group";
import type { EditTaskSessionsReceipt } from "../../model/task-rename";
import { EDIT_SESSIONS_COPY } from "../../model/task-rename/edit-sessions.constants";
import { isLinkToTaskPath } from "../task-file-move-links";
import { tryReadTaskProperties, verifyTaskNote } from "../task-note-id";

const { duplicateTask, taskChanged } = TASK_EDIT_COPY;
const { changed } = EDIT_SESSIONS_COPY;

export async function verifyOriginal(app: App, snapshot: TasksSnapshot, plan: EditTaskSessionsReceipt, isRetry: boolean) {
  const { task: { id, notePath: originalPath }, taskPath, originalCreatedAt, originalLink, isToday, groupLink } = plan;
  const { vault } = app;
  const { sourcePath, groups, sourceMarkdown } = snapshot;
  const original = vault.getFileByPath(originalPath);
  const destination = isRetry && originalPath !== taskPath ? vault.getFileByPath(taskPath) : undefined;
  const isOriginal = original && (await tryReadTaskProperties(vault, original))?.id === id;
  const isDestination = destination && (await tryReadTaskProperties(vault, destination))?.id === id;
  if (isOriginal && isDestination) throw new TaskEditError(duplicateTask);
  const file = isOriginal ? original : isDestination ? destination : undefined;
  if (!file || file.stat.ctime !== originalCreatedAt) throw new TaskEditError(taskChanged);
  const notePath = file === original ? originalPath : taskPath;
  const verified = await verifyTaskNote(vault, notePath, id, taskChanged);
  if (verified.file !== file) throw new TaskEditError(taskChanged);
  const rows = groups.flatMap((group) => group.tasks.filter(({ id: rowId, link }) => {
    if (rowId === id) return true;
    if (!link) return false;
    const isKnownLink = link === originalLink || isLinkToTaskPath(link, taskPath);
    if (!isKnownLink) return false;
    const { file: linked } = resolveLink(app, sourcePath, link);
    return linked === file || (!linked && notePath === taskPath && isRetry);
  }).map((row) => ({ group, row })));
  const [selected, duplicate] = rows;
  if (duplicate) throw new TaskEditError(duplicateTask);
  if (!selected || isTodayGroup(selected.group) !== isToday || selected.group.link !== groupLink)
    throw new TaskEditError(changed);
  const { row: { link, completed: isCompleted } } = selected;
  if (!link || isCompleted) throw new TaskEditError(changed);
  const { file: linked } = resolveLink(app, sourcePath, link);
  const isPendingLink = isRetry && !linked && notePath === taskPath;
  if (linked !== file && !isPendingLink) throw new TaskEditError(taskChanged);
  assertWritableGroup(selected.group, readEditableList(sourceMarkdown).diagnostics);
  const row: EditableTask = { ...selected.row, id, notePath, link };
  verified.assertUnchanged();
  return { ...verified, row };
}

export function updateRecurring(app: App, file: TFile, row: EditableTask, isRecurring: boolean) {
  const { vault, fileManager } = app;
  const { id, notePath } = row;
  let written: Awaited<ReturnType<typeof verifyTaskNote>> | undefined;
  let previous: { isPresent: boolean; value: unknown } | undefined;
  return {
    async prepare() {
      const before = await verifyTaskNote(vault, notePath, id, taskChanged);
      if (before.file !== file) throw new TaskEditError(taskChanged);
      if (Boolean(before.properties?.isRecurring) !== isRecurring) {
        await fileManager.processFrontMatter(file, (properties) => {
          before.assertUnchanged();
          if (properties[TASK_ID_FIELD] !== id) throw new TaskEditError(taskChanged);
          previous = {
            isPresent: Object.prototype.hasOwnProperty.call(properties, TASK_RECURRING_FIELD),
            value: properties[TASK_RECURRING_FIELD],
          };
          if (isRecurring) properties[TASK_RECURRING_FIELD] = true;
          else delete properties[TASK_RECURRING_FIELD];
        });
      }
      const after = await verifyTaskNote(vault, notePath, id, taskChanged);
      if (after.file !== file || Boolean(after.properties?.isRecurring) !== isRecurring) throw new TaskEditError(taskChanged);
      written = after;
      return after.assertUnchanged;
    },
    async rollback() {
      const saved = written;
      const original = previous;
      if (!saved || !original || file.path !== notePath || vault.getFileByPath(notePath) !== file) return;
      await fileManager.processFrontMatter(file, (properties) => {
        saved.assertUnchanged();
        const { [TASK_ID_FIELD]: currentId, [TASK_RECURRING_FIELD]: currentRecurring } = properties;
        if (currentId !== id || currentRecurring !== (isRecurring ? true : undefined)) throw new TaskEditError(changed);
        if (original.isPresent) properties[TASK_RECURRING_FIELD] = original.value;
        else delete properties[TASK_RECURRING_FIELD];
      });
    },
  };
}
