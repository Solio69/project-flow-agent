import { EMPTY_STRING } from "../../../../shared/lib";
import { noteName, vaultParentPath } from "../../../../shared/lib/note-path";
import { TASK_ID_PATTERN, TASK_ID_PREFIX } from "../current-tasks.constants";
import type { EditableTask } from "../task-edit";
import { COMPLETED_FOLDER_SUFFIX, COMPLETION_SUFFIX, MIN_COMPLETION_PREFIX } from "./constants";

export function isCompletedTaskPath(path: string) {
  return Boolean(vaultParentPath(path)?.endsWith(COMPLETED_FOLDER_SUFFIX));
}

export function completedTaskIdFromPath(path: string) {
  if (!isCompletedTaskPath(path)) return;
  const id = noteName(path);
  if (id && TASK_ID_PATTERN.test(id)) return id;
}

export function completedTaskPrefix(path: string) {
  if (!isCompletedTaskPath(path)) return;
  return COMPLETION_SUFFIX.exec(noteName(path))?.[1];
}

export function isMatchingPrefix(prefix: string, id: string) {
  const token = id.slice(TASK_ID_PREFIX.length);
  return prefix.length >= Math.min(MIN_COMPLETION_PREFIX, token.length) && token.startsWith(prefix);
}

export function withoutCompletionSuffix(title: string, id: string) {
  let base = title.trim();
  for (let match = COMPLETION_SUFFIX.exec(base); match && isMatchingPrefix(match[1], id); match = COMPLETION_SUFFIX.exec(base))
    base = base.replace(COMPLETION_SUFFIX, EMPTY_STRING).trimEnd();
  return base;
}

export function isInCompletedFolder({ completed: isCompleted, notePath }: EditableTask) {
  return isCompleted && isCompletedTaskPath(notePath);
}
