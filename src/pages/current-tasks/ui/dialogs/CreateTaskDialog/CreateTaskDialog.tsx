import { useState } from "react";
import { PLUS_ICON } from "../../../../../shared/ui";
import { TaskNameDialog, type TaskNameProject } from "../TaskNameDialog";
import { TASK_CREATE_COPY, TASK_CREATE_TITLE, type CreatedTaskReceipt, type CreateTask } from "../../../model/task-create";
import { DUPLICATE_TASK_COPY, DUPLICATE_TASK_ICON, type DuplicateSelection } from "../../../model/task-duplicate";
import { CREATE_FORM_COPY } from "./constants";

export type CreateTaskProject = TaskNameProject & { path: string };
export type RequestCreateTask = (project: CreateTaskProject, control: HTMLButtonElement) => void;
export type RequestDuplicateTask = (selection: DuplicateSelection, control: HTMLButtonElement) => void;
const { retry } = CREATE_FORM_COPY;
const { failed } = TASK_CREATE_COPY;

export function CreateTaskDialog({ project, createTask, duplicate, onClose }: {
  project: CreateTaskProject;
  createTask?: CreateTask;
  duplicate?: { initialTitle: string; isTitleTaken: (title: string) => boolean };
  onClose: (taskPath?: string) => void;
}) {
  const { path: projectPath } = project;
  const [pending, setPending] = useState<CreatedTaskReceipt>();
  const save = createTask ? async (title: string) => {
    const result = await createTask({ title, projectPath, pending });
    if (!result.ok) {
      const { pending: receipt } = result;
      setPending(receipt);
    }
    return result;
  } : undefined;

  return (
    <TaskNameDialog
      project={project}
      heading={duplicate ? DUPLICATE_TASK_COPY.action : TASK_CREATE_TITLE}
      icon={duplicate ? DUPLICATE_TASK_ICON : PLUS_ICON}
      initialTitle={duplicate?.initialTitle}
      isTitleTaken={pending ? undefined : duplicate?.isTitleTaken}
      submitLabel={pending ? retry : undefined}
      failedMessage={duplicate ? DUPLICATE_TASK_COPY.failed : failed}
      readOnly={Boolean(pending)}
      save={save}
      onClose={onClose}
    />
  );
}
