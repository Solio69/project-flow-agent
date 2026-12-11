import type { CreatedTaskReceipt, CreateTaskResult } from "../task-create";
import type { EditableTask } from "../task-edit";
import type { LinkedTaskGroup } from "../linked-tasks";
import type { TaskProject } from "../task-projects";

export { DUPLICATE_TASK_COPY, DUPLICATE_TASK_ICON } from "./constants";
export type DuplicateTaskRequest = { task: EditableTask; title: string };
export type DuplicateTask = (request: DuplicateTaskRequest) => Promise<CreateTaskResult>;
export type DuplicateSelection = { task: EditableTask; project: TaskProject };

export function isDuplicateTitleTaken(
  groups: LinkedTaskGroup[], projectPath: string, title: string, confirmedCopy?: CreatedTaskReceipt,
) {
  const key = title.trim().toLowerCase();
  return groups.some(({ notePath, tasks }) => tasks.some(({ projectPath: taskProject, title: other, id, notePath: taskPath }) => {
    const isConfirmedCopy = confirmedCopy && id === confirmedCopy.id && taskPath === confirmedCopy.path;
    return !isConfirmedCopy && (taskProject ?? notePath) === projectPath && other.trim().toLowerCase() === key;
  }));
}
