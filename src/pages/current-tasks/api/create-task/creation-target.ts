import type { App, TFile, TFolder, Vault } from "obsidian";
import { VAULT_PATH_SEPARATOR } from "../../../../shared/lib/note-path";
import { PROJECT_INBOX, TASK_CREATE_COPY, taskFilename, type CreateTaskRequest } from "../../model/task-create";
import { PROJECT_WORK, TASK_MOVE_COPY } from "../../model/task-move";
import { resolveProjectFolder } from "../resolve-project-folder";
import type { LinkedTaskGroup, TasksSnapshot } from "../../model/linked-tasks";

const { inboxMissing } = TASK_CREATE_COPY;
const { workMissing } = TASK_MOVE_COPY;

export type CreationTarget = {
  filename: string;
  folder: TFolder;
  path: string;
  project: LinkedTaskGroup;
  source: TFile;
  assertCurrent: () => void;
};

export function resolveCreationTarget(
  app: App,
  snapshot: TasksSnapshot,
  { title, projectPath }: CreateTaskRequest,
  isToday: boolean,
): CreationTarget {
  const filename = taskFilename(title);
  const folderName = isToday ? PROJECT_WORK : PROJECT_INBOX;
  const missingFolder = isToday ? workMissing : inboxMissing;
  const { folder, folderPath, project, source, assertCurrent } = resolveProjectFolder(
    app, snapshot, projectPath, folderName, missingFolder,
  );
  const path = `${folderPath}${VAULT_PATH_SEPARATOR}${filename}`;
  return { filename, folder, path, project, source, assertCurrent };
}

export function taskFilenameKey(filename: string) {
  return filename.normalize().toLowerCase();
}

export async function isTaskFilenameOccupied(vault: Vault, folder: TFolder | null, filename: string, path: string, excludePath?: string) {
  const filenameKey = taskFilenameKey(filename);
  const exact = vault.getAbstractFileByPath(path);
  const hasMatchingChild = folder?.children.some(({ name, path: childPath }) =>
    (!excludePath || childPath !== excludePath) && taskFilenameKey(name) === filenameKey);
  if ((exact && exact.path !== excludePath) || hasMatchingChild) return true;
  if (path === excludePath && vault.getFileByPath(path)) return false;
  return vault.adapter.exists(path, false);
}
