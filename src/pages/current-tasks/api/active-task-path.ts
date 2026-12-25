import type { Vault } from "obsidian";
import { filenameAt, noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../shared/lib/note-path";
import { PROJECT_INBOX, sessionBaseTitle, TASK_CREATE_COPY } from "../model/task-create";
import { TASK_EDIT_COPY, TaskEditError, type EditableTask } from "../model/task-edit";
import { PROJECT_WORK } from "../model/task-move";
import { chooseSessionFilename, isSessionFilenameOccupied } from "./create-task";

type DestinationOptions = {
  title?: string;
  originalName?: string;
  pendingPath?: string;
  projectFolder?: string;
  reservedFilenames?: ReadonlySet<string>;
};

export function taskFilePathIn(folderPath: string, notePath: string) {
  return `${folderPath}${VAULT_PATH_SEPARATOR}${filenameAt(notePath)}`;
}

export async function assertSessionDestination(vault: Vault, destination: string, source: string) {
  const folder = vaultParentPath(destination);
  if (!folder) throw new TaskEditError(TASK_EDIT_COPY.taskChanged);
  const name = filenameAt(folder);
  if (name !== PROJECT_INBOX && name !== PROJECT_WORK) return;
  const project = vaultParentPath(folder);
  if (!project) throw new TaskEditError(TASK_EDIT_COPY.taskChanged);
  if (await isSessionFilenameOccupied(vault, project, filenameAt(destination), source))
    throw new TaskEditError(TASK_CREATE_COPY.occupiedPath);
}

export async function activeTaskPath(
  vault: Vault, folder: string, { isRecurring, notePath }: EditableTask,
  { originalName = notePath, title, pendingPath, projectFolder, reservedFilenames }: DestinationOptions = {},
) {
  if (!isRecurring) return taskFilePathIn(folder, originalName);
  const project = projectFolder ?? vaultParentPath(folder);
  if (!project) throw new TaskEditError(TASK_EDIT_COPY.taskChanged);

  const base = sessionBaseTitle(title ?? noteName(originalName));
  const filename = await chooseSessionFilename(vault, project, base, {
    preferredFilename: pendingPath ?? originalName,
    excludePath: pendingPath ?? notePath,
    reservedFilenames,
  });
  return taskFilePathIn(folder, filename);
}
