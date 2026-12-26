import type { App, TFile } from "obsidian";
import type { TasksSnapshot } from "../../model/linked-tasks";
import { TASK_EDIT_COPY, TaskEditError, type TaskRow } from "../../model/task-edit";
import { PartialTaskSessionEdit, RenameTaskSourceChanged, TASK_RENAME_COPY, type RenameTaskRequest } from "../../model/task-rename";
import { EDIT_SESSIONS_COPY } from "../../model/task-rename/edit-sessions.constants";
import { confirmSessionOnDisk, inspectReferences } from "../create-task/session-receipt";
import { moveTaskFileAndUpdateList } from "../task-file-move";
import { isLinkToTaskPath } from "../task-file-move-links";
import { tryReadTaskProperties, verifyTaskNote } from "../task-note-id";
import { prepareSessionEdit, type EditSelection } from "./edit-plan";
import { updateRecurring, verifyOriginal } from "./original-task";
import { prepareSessionFiles } from "./session-files";
import { confirmOriginalRow, insertRemainingSessions } from "./session-links";

const { taskChanged } = TASK_EDIT_COPY;
const { changed } = EDIT_SESSIONS_COPY;
const { failed, linksIncomplete } = TASK_RENAME_COPY;

export async function editTaskSessions(
  app: App, snapshot: TasksSnapshot, request: RenameTaskRequest, selection?: EditSelection,
) {
  const { pending, task } = request;
  const { vault } = app;
  const { sourcePath, sourceMarkdown } = snapshot;
  const { plan, context } = await prepareSessionEdit(app, snapshot, request, selection);
  const { source, project, projectFolder, projectPath, assertCurrent } = context;
  const { taskPath, notes, isRecurring, title } = plan;
  const createdPaths = new Set(plan.createdPaths);
  let file: TFile | undefined;
  let recurringUpdate: ReturnType<typeof updateRecurring> | undefined;
  const inspect = (markdown: string) => inspectReferences(app, sourcePath, projectPath, title, markdown, notes);

  async function assertSource() {
    const current = await vault.read(source);
    assertCurrent();
    if (current !== sourceMarkdown) throw new RenameTaskSourceChanged(current);
  }

  try {
    await assertSource();
    const original = await verifyOriginal(app, snapshot, plan, Boolean(pending));
    const { file: sourceFile, row, properties, assertUnchanged } = original;
    file = sourceFile;
    if (selection && selection.file !== file) throw new TaskEditError(taskChanged);
    const isModeChanged = Boolean(properties?.isRecurring) !== isRecurring;
    if (!pending && !isModeChanged) throw new TaskEditError(changed);
    const { linkedPaths, isConflicting } = inspect(sourceMarkdown);
    const isLinkMissing = plan.linkedPaths.some((path) => !linkedPaths.has(path));
    const isForeignLink = [...linkedPaths].some((path) => !createdPaths.has(path));
    if (isConflicting || isLinkMissing || isForeignLink) throw new TaskEditError(changed);

    const editList = (markdown: string, selected: TaskRow) =>
      insertRemainingSessions(markdown, selected, project.link, plan, linkedPaths.size);
    editList(sourceMarkdown, row);
    const files = await prepareSessionFiles(vault, projectFolder, plan, sourceFile, createdPaths, async () => {
      await assertSource();
      assertUnchanged();
    });
    function assertFiles() {
      assertCurrent();
      files.assertFiles();
    }

    const isAtDestination = row.notePath === taskPath;
    const isListCurrent = isLinkToTaskPath(row.link, taskPath) && linkedPaths.size === notes.length;
    if (isModeChanged) recurringUpdate = updateRecurring(app, sourceFile, row, isRecurring);
    if (!isAtDestination || !isListCurrent || isModeChanged) {
      await moveTaskFileAndUpdateList(app, snapshot, row, {
        taskPath, source, isListUpdateOnly: isAtDestination, restoreOnFailure: true, editList,
        prepareFile: recurringUpdate?.prepare,
        verifyBeforeChange: files.verifyDestinations,
        assertCurrent: assertFiles,
        failedMessage: failed,
        partialError: (path) => new TaskEditError(linksIncomplete(path)),
      });
    }

    const visited = await verifyTaskNote(vault, taskPath, task.id, taskChanged);
    const current = await vault.read(source);
    assertFiles();
    visited.assertUnchanged();
    const recorded = inspect(current);
    const isOriginalSaved = visited.file === file && Boolean(visited.properties?.isRecurring) === isRecurring;
    const isListSaved = !recorded.isConflicting && recorded.linkedPaths.size === notes.length;
    if (!isOriginalSaved || !isListSaved) throw new TaskEditError(changed);
    const confirmedRow = confirmOriginalRow(app, current, file, plan);
    insertRemainingSessions(current, confirmedRow, project.link, plan, notes.length);
    return taskPath;
  } catch (error) {
    const linkedPaths = new Set(plan.linkedPaths);
    let isOriginalEdited = plan.isOriginalEdited;
    const latest = await vault.read(source).catch(() => undefined);
    if (latest === sourceMarkdown && file?.path === task.notePath && !plan.isOriginalEdited) {
      try {
        await recurringUpdate?.rollback();
      } catch {
        //TODO: Если версия файла изменилась, оставляем его фактическое состояние для подтверждённого повтора.
      }
    }
    if (file && vault.getFileByPath(file.path) === file) {
      const properties = await tryReadTaskProperties(vault, file);
      const isMoved = file.path === taskPath && taskPath !== task.notePath;
      const isModeSaved = Boolean(properties?.isRecurring) === isRecurring;
      isOriginalEdited ||= properties?.id === task.id && (isMoved || isModeSaved);
    }
    for (const note of notes) if (await confirmSessionOnDisk(vault, note)) createdPaths.add(note.path);
    if (!pending && !isOriginalEdited && !createdPaths.size) throw error;
    if (latest !== undefined) {
      try {
        assertCurrent();
        const { linkedPaths: observed, isConflicting } = inspect(latest);
        if (!isConflicting) observed.forEach((path) => { if (createdPaths.has(path)) linkedPaths.add(path); });
      } catch {
        //TODO: Квитанция сохраняет последнее подтверждённое состояние.
      }
    }
    throw new PartialTaskSessionEdit({
      ...plan, createdPaths: [...createdPaths], linkedPaths: [...linkedPaths], isOriginalEdited,
    }, latest ?? sourceMarkdown, error instanceof TaskEditError ? error.message : failed);
  }
}
