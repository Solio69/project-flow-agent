import { parseLinktext } from "obsidian";
import { noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../shared/lib/note-path";
import { TASK_ID_PATTERN } from "../model/current-tasks.constants";
import type { HistoryRow } from "../model/task-history";
import { LEGACY_COMPLETED_FOLDER } from "../model/task-history/constants";
import { completedTaskIdAt, isReusableCompletedPath, isCompletedTaskPath, matchesCompletedTaskId } from "./completed-folder";

export function legacyHistoryTaskId(link?: string) {
  if (!link) return;
  const canonicalId = completedTaskIdAt(link);
  if (canonicalId) return canonicalId;
  const { path } = parseLinktext(link);
  const folder = vaultParentPath(path);
  const name = noteName(path);
  if (!TASK_ID_PATTERN.test(name)) return;
  if (!folder) return name;
  const isLegacyFolder = folder === LEGACY_COMPLETED_FOLDER ||
    folder.endsWith(`${VAULT_PATH_SEPARATOR}${LEGACY_COMPLETED_FOLDER}`);
  if (isLegacyFolder) return name;
}

export function historyTaskId({ taskId, reference }: HistoryRow) {
  const legacyId = legacyHistoryTaskId(reference?.link);
  if (taskId === undefined) return legacyId;
  if (legacyId && taskId !== legacyId) return null;
  return taskId && reference && matchesCompletedTaskId(reference.link, taskId) ? taskId : null;
}

export function hasCompatibleHistoryId(path: string, id: string | undefined, recordedId: string | null | undefined) {
  if (recordedId === null || (recordedId !== undefined && id !== recordedId)) return false;
  const legacyId = legacyHistoryTaskId(path);
  if (legacyId) return legacyId === id;
  if (!isCompletedTaskPath(path)) return true;
  if (recordedId === undefined && isReusableCompletedPath(path)) return id === undefined;
  return recordedId !== undefined && matchesCompletedTaskId(path, recordedId);
}
