import type { App } from "obsidian";
import type { TasksSnapshot } from "../model/linked-tasks";
import { TASK_CREATE_COPY, type CreatedTaskReceipt } from "../model/task-create";
import { DUPLICATE_TASK_COPY, isDuplicateTitleTaken, type DuplicateTaskRequest } from "../model/task-duplicate";
import { isEditableTask, TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { describeTaskProjects } from "../model/task-projects";
import { createCurrentTask } from "./create-task";

const { projectMissing } = TASK_CREATE_COPY;
const { taskChanged, duplicateTask } = TASK_EDIT_COPY;
const { occupied } = DUPLICATE_TASK_COPY;

export async function duplicateCurrentTask(
  app: App, snapshot: TasksSnapshot, { task, title }: DuplicateTaskRequest, pending?: CreatedTaskReceipt,
) {
  const { groups } = snapshot;
  const { id, notePath, link } = task;
  const rows = groups.flatMap(({ tasks }) => tasks);
  const [source, duplicate] = rows.filter(({ id: rowId, notePath: rowPath }) => rowId === id || rowPath === notePath);
  if (duplicate) throw new TaskEditError(duplicateTask);
  if (!source || !isEditableTask(source) || source.id !== id || source.notePath !== notePath || source.link !== link)
    throw new TaskEditError(taskChanged);

  const owner = describeTaskProjects(groups, notePath)?.owner;
  if (!owner) throw new TaskEditError(projectMissing);
  const { path: projectPath } = owner;
  if (!pending && isDuplicateTitleTaken(groups, projectPath, title)) throw new TaskEditError(occupied);
  return createCurrentTask(app, snapshot, { title, projectPath, afterTask: source, pending });
}
