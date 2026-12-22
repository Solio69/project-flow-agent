import type { App } from "obsidian";
import { VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../shared/lib/note-path";
import type { TasksSnapshot } from "../model/linked-tasks";
import { PROJECT_ARCHIVE } from "../model/task-archive";
import { isCompletedTaskStoredById, TASK_COMPLETION_COPY } from "../model/task-completion";
import { PROJECT_INBOX, TASK_CREATE_COPY } from "../model/task-create";
import { TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { describeTaskProjects } from "../model/task-projects";
import {
  PartialTaskTransfer, TASK_TRANSFER_COPY, transferListRow, type TransferTaskRequest,
} from "../model/task-transfer";
import { ensureCompletedFolder, matchesCompletedTaskId } from "./completed-folder";
import { resolveProjectInbox } from "./resolve-project-folder";
import { prepareCompletionProperties, readCompletionProperties, withCompletionRollback } from "./task-completion-properties";
import { moveTaskFileAndUpdateList, taskFilePathIn } from "./task-file-move";
import { verifyTaskNote } from "./task-note-id";

const { projectMissing } = TASK_CREATE_COPY;
const { folderMissing } = TASK_COMPLETION_COPY;
const { taskChanged } = TASK_EDIT_COPY;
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

  const { inboxPath, project, source, assertCurrent } = resolveProjectInbox(app, snapshot, projectPath);
  const isStoredById = isCompletedTaskStoredById(task);
  const parent = vaultParentPath(inboxPath);
  const completedFolder = isStoredById && parent
    ? await ensureCompletedFolder(app.vault, `${parent}${VAULT_PATH_SEPARATOR}${PROJECT_ARCHIVE}`)
    : undefined;
  const taskPath = taskFilePathIn(completedFolder?.path ?? inboxPath, notePath);
  if (pending) {
    const { taskPath: pendingTaskPath, projectPath: pendingProjectPath } = pending;
    if (pendingTaskPath !== taskPath || pendingProjectPath !== projectPath) throw new TaskEditError(taskChanged);
  }

  let propertiesUpdate: ReturnType<typeof prepareCompletionProperties> | undefined;
  if (completedFolder) {
    const path = pending ? taskPath : notePath;
    const { file, assertUnchanged } = await verifyTaskNote(app.vault, path, id, taskChanged);
    const properties = await readCompletionProperties(app, file);
    assertUnchanged();
    if (pending && properties.origin !== PROJECT_INBOX) throw new TaskEditError(taskChanged);
    if (!pending) propertiesUpdate = prepareCompletionProperties(
      app, file, path, id, properties, { ...properties, origin: PROJECT_INBOX },
    );
  }
  return withCompletionRollback(propertiesUpdate, () =>
    moveTaskFileAndUpdateList(app, snapshot, task, {
      taskPath, source, isListUpdateOnly: Boolean(pending), failedMessage: failed,
      restoreOnFailure: Boolean(completedFolder), prepareFile: propertiesUpdate?.write,
      assertCurrent: () => {
        assertCurrent();
        if (completedFolder && app.vault.getFolderByPath(completedFolder.path) !== completedFolder)
          throw new TaskEditError(folderMissing(completedFolder.path));
      },
      editList: (markdown, row) => transferListRow(markdown, row, project.line),
      partialError: (path) => new PartialTaskTransfer({ taskPath: path, projectPath }),
    }),
  );
}
