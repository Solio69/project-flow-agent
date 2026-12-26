import { useState } from "react";
import { PLUS_ICON } from "../../../../../shared/ui";
import { SPACE } from "../../../../../shared/lib";
import type { TaskPeriod } from "../../../model/types";
import { taskCountText } from "../../task-count";
import { INITIAL_SESSIONS, SessionOptions } from "../SessionOptions";
import { TaskNameDialog, type TaskNameOptions, type TaskNameProject } from "../TaskNameDialog";
import { sessionBaseTitle, TASK_CREATE_COPY, TASK_CREATE_TITLE, type CreatedTaskReceipt, type CreateTask } from "../../../model/task-create";
import { DUPLICATE_TASK_COPY, DUPLICATE_TASK_ICON, type DuplicateSelection } from "../../../model/task-duplicate";
import { CREATED_TASK_FORMS, CREATE_FORM_COPY } from "./constants";

export type CreateTaskProject = TaskNameProject & { path: string };
export type RequestCreateTask = (project: CreateTaskProject, control: HTMLButtonElement) => void;
export type RequestDuplicateTask = (selection: DuplicateSelection, control: HTMLButtonElement) => void;
const { create, retry } = CREATE_FORM_COPY;
const { failed } = TASK_CREATE_COPY;

export function CreateTaskDialog({ project, period, createTask, duplicate, onClose }: {
  project: CreateTaskProject;
  period?: TaskPeriod;
  createTask?: CreateTask;
  duplicate?: { initialTitle: string; isTitleTaken: (title: string) => boolean; inputTitle: (value: string) => string };
  onClose: (taskPath?: string) => void;
}) {
  const { path } = project;
  const [pending, setPending] = useState<CreatedTaskReceipt>();
  const [sessions, setSessions] = useState(INITIAL_SESSIONS);
  const { isEnabled, count } = sessions;
  const sessionCount = isEnabled && !duplicate ? count : undefined;
  const createLabel = sessionCount ? `${create}${SPACE}${taskCountText(sessionCount, CREATED_TASK_FORMS)}` : undefined;
  const save = createTask ? async (title: string) => {
    const result = await createTask({ title, projectPath: path, pending, sessionCount });
    if (!result.ok) setPending(result.pending);
    return result;
  } : undefined;

  function renderOptions({ isDisabled }: TaskNameOptions) {
    if (duplicate) return null;
    return <SessionOptions value={sessions} period={period} isDisabled={isDisabled} onChange={setSessions} />;
  }

  return (
    <TaskNameDialog
      project={project}
      heading={duplicate ? DUPLICATE_TASK_COPY.action : TASK_CREATE_TITLE}
      icon={duplicate ? DUPLICATE_TASK_ICON : PLUS_ICON}
      initialTitle={duplicate?.initialTitle}
      inputTitle={sessionCount ? sessionBaseTitle : duplicate?.inputTitle}
      isTitleTaken={pending ? undefined : duplicate?.isTitleTaken}
      submitLabel={pending ? retry : createLabel}
      renderOptions={renderOptions}
      failedMessage={duplicate ? DUPLICATE_TASK_COPY.failed : failed}
      readOnly={Boolean(pending)}
      save={save}
      onClose={onClose}
    />
  );
}
