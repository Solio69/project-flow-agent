import { parseLinktext, type Vault } from "obsidian";
import { EMPTY_STRING, isString } from "../../../shared/lib";
import { filenameAt, MARKDOWN_EXTENSION, MARKDOWN_EXTENSION_PATTERN, noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../shared/lib/note-path";
import { TASK_ID_PREFIX } from "../model/current-tasks.constants";
import {
  COMPLETED_FOLDER, completedTaskIdFromPath, completedTaskPrefix, isCompletedTaskPath, isMatchingPrefix,
  TASK_COMPLETION_COPY, withoutCompletionSuffix,
} from "../model/task-completion";
import { COMPLETION_SEPARATOR, INVALID_COMPLETION_FILENAME, MIN_COMPLETION_PREFIX, SAFE_TASK_ID } from "../model/task-completion/constants";
import { TASK_CREATE_COPY } from "../model/task-create";
import { GENERATED_COMPLETION_SUFFIX, SESSION_NUMBER_SUFFIX, SESSION_TITLE_SUFFIX } from "../model/task-create/constants";
import { chooseSessionFilename } from "./create-task/session-filename";
import { assertTaskLinkPath, TaskEditError, type EditableTask } from "../model/task-edit";
import { isTaskFilenameOccupied } from "./create-task/creation-target";
import { fitFilename } from "./fit-filename";

const { folderMissing, originMissing, failed } = TASK_COMPLETION_COPY;

export { isCompletedTaskPath };

type CompletedPathOptions = { isRecurring?: boolean; excludePath?: string };

function archiveFilename(vault: Vault, parent: string, activeName: string, prefix?: string) {
  const title = noteName(activeName);
  const number = title.match(SESSION_TITLE_SUFFIX)?.[0] ?? EMPTY_STRING;
  const stem = title.slice(0, title.length - number.length);
  const identifier = prefix ? `${COMPLETION_SEPARATOR}${prefix}` : EMPTY_STRING;
  const extension = activeName.match(MARKDOWN_EXTENSION_PATTERN)?.[0] ?? MARKDOWN_EXTENSION;
  const suffix = `${number}${identifier}${extension}`;
  return fitFilename(vault.adapter, parent, stem, suffix);
}

function activeFilenameAt(path: string, id: string) {
  const title = noteName(path);
  const base = withoutCompletionSuffix(title, id);
  return base === title ? filenameAt(path) : `${base}${MARKDOWN_EXTENSION}`;
}

export async function completionSourceName(
  vault: Vault, projectPath: string | undefined, path: string, id: string, isRecurring?: boolean,
) {
  const activeName = activeFilenameAt(path, id);
  if (!isRecurring || SESSION_NUMBER_SUFFIX.test(activeName)) return activeName;
  if (!projectPath) throw new TaskEditError(originMissing);
  return chooseSessionFilename(vault, projectPath, noteName(activeName));
}

export function originalCompletionName(vault: Vault, { notePath, id }: EditableTask, name: unknown) {
  const suffix = completedTaskPrefix(notePath);
  const prefix = suffix && isMatchingPrefix(suffix, id) ? suffix : undefined;
  const actual = activeFilenameAt(notePath, id);
  const isLegacyId = completedTaskIdFromPath(notePath) === id;
  if (!name && !isLegacyId) return actual;
  if (!isString(name) || !name.trim() || INVALID_COMPLETION_FILENAME.test(name))
    throw new TaskEditError(originMissing);
  assertTaskLinkPath(name);
  const original = MARKDOWN_EXTENSION_PATTERN.test(name) ? name : `${name}${MARKDOWN_EXTENSION}`;
  if (isLegacyId) return original;
  const parent = `${vaultParentPath(notePath)}${VAULT_PATH_SEPARATOR}`;
  const expected = archiveFilename(vault, parent, original, prefix);
  return expected === filenameAt(notePath) ? original : actual;
}

export function completedTaskIdAt(link: string | undefined) {
  if (!link) return;
  const { path } = parseLinktext(link);
  return completedTaskIdFromPath(path);
}

export function matchesCompletedTaskId(path: string, id: string | undefined) {
  const prefix = completedTaskPrefix(path);
  if (prefix && id && isMatchingPrefix(prefix, id)) return true;
  if (prefix && GENERATED_COMPLETION_SUFFIX.test(noteName(path))) return false;
  const expected = completedTaskIdAt(path);
  return expected === undefined || expected === id;
}

export function hasCompletionIdInPath(path: string) {
  return Boolean(completedTaskIdAt(path) || completedTaskPrefix(path));
}

export function isReusableCompletedPath(path: string) {
  return isCompletedTaskPath(path) && !hasCompletionIdInPath(path);
}

export async function completedTaskPath(
  vault: Vault, folderPath: string, activeFilename: string, id: string,
  { isRecurring = false, excludePath }: CompletedPathOptions = {},
) {
  const folder = vault.getFolderByPath(folderPath);
  if (!folder) throw new TaskEditError(folderMissing(folderPath));
  if (!SAFE_TASK_ID.test(id)) throw new TaskEditError(failed);
  const token = id.slice(TASK_ID_PREFIX.length);
  const parent = `${folderPath}${VAULT_PATH_SEPARATOR}`;
  const availablePath = async (prefix?: string) => {
    const name = archiveFilename(vault, parent, activeFilename, prefix);
    if (!name) throw new TaskEditError(failed);
    const path = `${parent}${name}`;
    if (!await isTaskFilenameOccupied(vault, folder, name, path, excludePath)) return path;
  };
  if (!isRecurring) {
    const original = await availablePath();
    if (original) return original;
  }
  for (let size = Math.min(MIN_COMPLETION_PREFIX, token.length); size <= token.length; size++) {
    const path = await availablePath(token.slice(0, size));
    if (path) return path;
  }
  throw new TaskEditError(TASK_CREATE_COPY.occupiedPath);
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
