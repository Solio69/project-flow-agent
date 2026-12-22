import { parseLinktext, type Vault } from "obsidian";
import { VAULT_PATH_SEPARATOR } from "../../../shared/lib/note-path";
import { COMPLETED_FOLDER, completedTaskIdFromPath, TASK_COMPLETION_COPY } from "../model/task-completion";
import { TaskEditError } from "../model/task-edit";

const { folderMissing } = TASK_COMPLETION_COPY;

export function completedTaskIdAt(link: string | undefined) {
  if (!link) return;
  const { path } = parseLinktext(link);
  return completedTaskIdFromPath(path);
}

export function matchesCompletedTaskId(path: string, id: string | undefined) {
  const expected = completedTaskIdAt(path);
  return expected === undefined || expected === id;
}

export async function ensureCompletedFolder(vault: Vault, archive: string) {
  const parent = vault.getFolderByPath(archive);
  if (!parent) throw new TaskEditError(folderMissing(archive));
  const path = `${archive}${VAULT_PATH_SEPARATOR}${COMPLETED_FOLDER}`;
  const existing = vault.getFolderByPath(path);
  if (existing) return existing;
  try {
    return await vault.createFolder(path);
  } catch {
    const folder = vault.getFolderByPath(path);
    if (folder && vault.getFolderByPath(archive) === parent) return folder;
    throw new TaskEditError(folderMissing(path));
  }
}
