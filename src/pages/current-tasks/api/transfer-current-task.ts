import type { App } from "obsidian";
import { noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../shared/lib/note-path";
import type { TasksSnapshot } from "../model/linked-tasks";
import { PROJECT_ARCHIVE } from "../model/task-archive";
import { isInCompletedFolder, TASK_COMPLETION_COPY } from "../model/task-completion";
import { PROJECT_INBOX, TASK_CREATE_COPY } from "../model/task-create";
import { TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { describeTaskProjects } from "../model/task-projects";
import {
  PartialTaskTransfer, TASK_TRANSFER_COPY, transferListRow, type TransferTaskRequest,
} from "../model/task-transfer";
import { completedTaskPath, ensureCompletedFolder, matchesCompletedTaskId, originalCompletionName } from "./completed-folder";
import { activeTaskPath } from "./active-task-path";
import { protectTaskHistory } from "./history-mutation-guard";
import { resolveProjectInbox } from "./resolve-project-folder";
import { prepareCompletionProperties, readCompletionProperties, withCompletionRollback } from "./task-completion-properties";
import { moveTaskFileAndUpdateList } from "./task-file-move";
import { verifyTaskNote } from "./task-note-id";

const { projectMissing } = TASK_CREATE_COPY;
const { folderMissing } = TASK_COMPLETION_COPY;
const { duplicateTask, taskChanged } = TASK_EDIT_COPY;
const { failed, sameProject } = TASK_TRANSFER_COPY;

export async function transferCurrentTask(
  app: App,
  snapshot: TasksSnapshot,
  { task, projectPath, pending }: TransferTaskRequest,
) {
  const { groups } = snapshot;
  const { id, notePath } = task;
  if (!matchesCompletedTaskId(notePath, id)) throw new TaskEditError(taskChanged);
  const candidates = describeTaskProjects(groups, notePath);
  if (candidates?.owner.path === projectPath) throw new TaskEditError(sameProject);
  if (!candidates?.destinations.some(({ path }) => projectPath === path)) throw new TaskEditError(projectMissing);
  const [selected, duplicate] = groups.flatMap(({ tasks }) => tasks).filter((row) =>
    row.id === id || row.notePath === notePath || (pending && row.link === task.link));
  if (duplicate) throw new TaskEditError(duplicateTask);
  if (!selected || selected.completed !== task.completed) throw new TaskEditError(taskChanged);
  const historyGuard = await protectTaskHistory(app, snapshot, task);

  const { inboxPath, project, source, assertCurrent } = resolveProjectInbox(app, snapshot, projectPath);
  const isArchived = isInCompletedFolder(task);
  const parent = vaultParentPath(inboxPath);
  const completedFolder = isArchived && parent
    ? await ensureCompletedFolder(app.vault, `${parent}${VAULT_PATH_SEPARATOR}${PROJECT_ARCHIVE}`)
    : undefined;
  if (pending && pending.projectPath !== projectPath) throw new TaskEditError(taskChanged);
  let taskPath: string;
  let propertiesUpdate: ReturnType<typeof prepareCompletionProperties> | undefined;
  if (completedFolder) {
    const path = pending?.taskPath ?? notePath;
    const { file, assertUnchanged } = await verifyTaskNote(app.vault, path, id, taskChanged);
    const properties = await readCompletionProperties(app, file);
    assertUnchanged();
    const name = originalCompletionName(app.vault, task, properties.name);
    taskPath = await completedTaskPath(app.vault, completedFolder.path, name, id, {
      isRecurring: task.isRecurring, excludePath: pending?.taskPath,
    });
    if (pending && properties.origin !== PROJECT_INBOX) throw new TaskEditError(taskChanged);
    if (!pending) propertiesUpdate = prepareCompletionProperties(
      app, file, path, id, properties, { ...properties, name, title: noteName(name), origin: PROJECT_INBOX, aliasOrigin: undefined },
    );
  } else taskPath = await activeTaskPath(app.vault, inboxPath, task, { pendingPath: pending?.taskPath });
  if (pending && pending.taskPath !== taskPath) throw new TaskEditError(taskChanged);
  return withCompletionRollback(propertiesUpdate, () =>
    moveTaskFileAndUpdateList(app, snapshot, task, {
      taskPath, source, isListUpdateOnly: Boolean(pending), failedMessage: failed,
      isPathReused: historyGuard?.isPathReused,
      completionId: isArchived ? id : undefined,
      restoreOnFailure: Boolean(completedFolder), prepareFile: propertiesUpdate?.write,
      verifyBeforeChange: historyGuard?.verifyCurrent,
      assertCurrent: () => {
        assertCurrent();
        historyGuard?.assertCurrent();
        if (completedFolder && app.vault.getFolderByPath(completedFolder.path) !== completedFolder)
          throw new TaskEditError(folderMissing(completedFolder.path));
      },
      editList: (markdown, row) => transferListRow(markdown, row, project.line),
      partialError: (path) => new PartialTaskTransfer({ taskPath: path, projectPath }),
    }),
  );
}
