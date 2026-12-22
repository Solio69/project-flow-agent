import { noteName, vaultParentPath } from "../../../../shared/lib/note-path";
import { TASK_ID_PATTERN } from "../current-tasks.constants";
import type { EditableTask } from "../task-edit";
import { COMPLETED_FOLDER_SUFFIX } from "./constants";

export function completedTaskIdFromPath(path: string) {
  const folder = vaultParentPath(path);
  if (!folder?.endsWith(COMPLETED_FOLDER_SUFFIX)) return;
  const id = noteName(path);
  if (id && TASK_ID_PATTERN.test(id)) return id;
}

export function isCompletedTaskStoredById({ completed: isCompleted, id, notePath }: EditableTask) {
  return isCompleted && completedTaskIdFromPath(notePath) === id;
}
