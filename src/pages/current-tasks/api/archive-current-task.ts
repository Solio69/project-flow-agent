import type { App, TFile } from "obsidian";
import { resolveLink } from "../../../shared/api/obsidian";
import type { TasksSnapshot } from "../model/linked-tasks";
import { archiveListRow, PartialTaskArchive, type ArchiveRetry, type ArchiveTaskRequest } from "../model/task-archive";
import { TASK_CREATE_COPY } from "../model/task-create";
import { PRESERVED_LINE_ENDING, rowPartIndex, TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { isTodayGroup } from "../model/task-group";
import { describeTaskProjects } from "../model/task-projects";
import { isTaskNotePath } from "../model/task-note-path";
import { matchesCompletedTaskId } from "./completed-folder";
import { protectTaskHistory } from "./history-mutation-guard";
import { assertCurrentSource, requireSource } from "./source-note";
import { verifyTaskNote } from "./task-note-id";
import { trashSystem } from "./trash-system";

const { conflict, duplicateTask, taskChanged } = TASK_EDIT_COPY;
const { projectMissing } = TASK_CREATE_COPY;

export async function archiveCurrentTask(app: App, snapshot: TasksSnapshot, { task, pending }: ArchiveTaskRequest) {
  const { vault } = app;
  const { notePath, id, link } = task;
  if (!isTaskNotePath(notePath) || !matchesCompletedTaskId(notePath, id)) throw new TaskEditError(taskChanged);
  const { sourcePath, sourceMarkdown, groups } = snapshot;
  const source = requireSource(app, sourcePath);
  const rows = groups.flatMap(({ tasks }) => tasks);
  const owner = describeTaskProjects(groups, notePath)?.owner;
  if (!owner) throw new TaskEditError(projectMissing);
  const projectLink = groups.find(({ notePath: path }) => path === owner.path)?.link;
  const projectFile = projectLink && resolveLink(app, sourcePath, projectLink).file;
  if (!projectFile || projectFile.path !== owner.path) throw new TaskEditError(projectMissing);
  const [selected, duplicate] = rows.filter((row) => row.id === id || row.notePath === notePath || row.link === link);
  if (duplicate) throw new TaskEditError(duplicateTask);

  if (pending) {
    if (pending.taskPath !== notePath || pending.id !== id || pending.link !== link || pending.sourcePath !== sourcePath)
      throw new TaskEditError(taskChanged);
    if (await vault.adapter.exists(notePath, false) || vault.getAbstractFileByPath(notePath) || resolveLink(app, sourcePath, link).file)
      throw new TaskEditError(taskChanged);
    if (!selected) return notePath;
  } else if (!selected || selected.notePath !== notePath || selected.id !== id) {
    throw new TaskEditError(taskChanged);
  }
  if (!selected || selected.completed !== task.completed || selected.link !== link) throw new TaskEditError(taskChanged);
  const sourceRow = sourceMarkdown.split(PRESERVED_LINE_ENDING)[rowPartIndex(selected.line)];
  if (pending && pending.sourceRow !== sourceRow) throw new TaskEditError(conflict);
  const receipt: ArchiveRetry = { taskPath: notePath, id, link, sourcePath, sourceRow };
  const group = groups.find(({ tasks }) => tasks.includes(selected));
  if (!group || (!isTodayGroup(group) && group.notePath !== owner.path)) throw new TaskEditError(projectMissing);
  const next = archiveListRow(sourceMarkdown, { line: selected.line, link });
  const historyGuard = await protectTaskHistory(app, snapshot, task);

  let removedFile: TFile | undefined;
  if (!pending) {
    const { file, markdown, assertUnchanged } = await verifyTaskNote(vault, notePath, id, taskChanged);
    const verifyRecords = async () => {
      const { stat: { mtime, size } } = source;
      if (await vault.read(source) !== sourceMarkdown) throw new TaskEditError(conflict);
      await historyGuard?.verifyCurrent();
      const assertRecords = () => {
        assertCurrentSource(app, source, sourcePath);
        historyGuard?.assertCurrent();
        if (source.stat.mtime !== mtime || source.stat.size !== size) throw new TaskEditError(conflict);
        if (resolveLink(app, sourcePath, projectLink).file !== projectFile || projectFile.path !== owner.path)
          throw new TaskEditError(projectMissing);
      };
      assertRecords();
      return assertRecords;
    };
    await verifyRecords();
    await trashSystem(vault, notePath, markdown, () => {
      assertUnchanged();
      if (resolveLink(app, sourcePath, link).file !== file) throw new TaskEditError(taskChanged);
    }, verifyRecords);
    removedFile = file;
  }

  try {
    const saved = await vault.process(source, (current) => {
      assertCurrentSource(app, source, sourcePath);
      if (current !== sourceMarkdown) throw new TaskEditError(conflict);
      const currentFile = vault.getAbstractFileByPath(notePath);
      const { file: currentLink } = resolveLink(app, sourcePath, link);
      if ((currentFile && currentFile !== removedFile) || (currentLink && currentLink !== removedFile))
        throw new TaskEditError(taskChanged);
      return next;
    });
    if (saved !== next) throw new TaskEditError(conflict);
  } catch {
    if (await vault.read(source).catch(() => undefined) !== next) throw new PartialTaskArchive(receipt);
  }
  return notePath;
}
