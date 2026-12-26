import { useState } from "react";
import { noteName } from "../../../../../shared/lib/note-path";
import { INITIAL_SESSIONS, SessionOptions, type SessionSettings } from "../SessionOptions";
import { TaskNameDialog, type TaskNameOptions, type TaskNameProject } from "../TaskNameDialog";
import { MIN_SESSION_COUNT, sessionBaseTitle } from "../../../model/task-create";
import type { EditableTask } from "../../../model/task-edit";
import type { TaskPeriod } from "../../../model/types";
import {
  editableTaskTitle, toggleSessionTitle, TASK_RENAME_COPY, TASK_RENAME_ICON, TASK_RENAME_TITLE,
  type EditTaskSessionsReceipt, type RenameTask,
} from "../../../model/task-rename";
import { EDIT_COPY } from "./constants";

const { failed } = TASK_RENAME_COPY;

type RenameTarget = { task: EditableTask; project: TaskNameProject; isToday: boolean };
export type RenameSelection = RenameTarget & { sourceMarkdown: string };
export type RequestRenameTask = (selection: RenameTarget, control: HTMLButtonElement) => void;

export function RenameTaskDialog({ selection, period, renameTask, onClose }: {
  selection: RenameSelection;
  period?: TaskPeriod;
  renameTask?: RenameTask;
  onClose: () => void;
}) {
  const { task, project, isToday, sourceMarkdown } = selection;
  const { notePath, completed: isCompleted, isRecurring: isSession = false } = task;
  const initialTitle = noteName(notePath);
  const [confirmedSource, setConfirmedSource] = useState(sourceMarkdown);
  const [pending, setPending] = useState<EditTaskSessionsReceipt>();
  const [sessions, setSessions] = useState({ ...INITIAL_SESSIONS, isEnabled: isSession });
  const { isEnabled, count } = sessions;
  const isConverting = !isCompleted && !isSession && isEnabled;
  const sessionCount = isConverting ? count : undefined;
  const isRecurring = isCompleted ? undefined : isEnabled;
  const save = renameTask ? async (title: string) => {
    const result = await renameTask({ title, task, sourceMarkdown: confirmedSource, isRecurring, sessionCount, pending });
    if (!result.ok) {
      const { latestSourceMarkdown } = result;
      setPending(result.pending);
      if (latestSourceMarkdown !== undefined) setConfirmedSource(latestSourceMarkdown);
    }
    return result;
  } : undefined;

  function inputTitle(value: string) {
    if (isConverting) return sessionBaseTitle(value);
    if (isSession && !isEnabled) return toggleSessionTitle(task, value, false);
    return editableTaskTitle(task, value);
  }

  function editImpact() {
    if (isSession) return isEnabled ? EDIT_COPY.current : EDIT_COPY.disable;
    if (!isEnabled) return;
    if (count === MIN_SESSION_COUNT) return EDIT_COPY.single;
    return isToday ? EDIT_COPY.inWork(count - 1, project.title) : EDIT_COPY.inProject;
  }

  function renderOptions({ isDisabled, title, changeTitle }: TaskNameOptions) {
    if (isCompleted) return null;

    function handleChange(next: SessionSettings) {
      if (isSession) changeTitle(toggleSessionTitle(task, title, next.isEnabled));
      setSessions(next);
    }

    return (
      <SessionOptions
        value={sessions}
        period={period}
        isDisabled={isDisabled}
        isSingleSession={isSession}
        impact={editImpact()}
        onChange={handleChange}
      />
    );
  }

  return (
    <TaskNameDialog
      project={project}
      heading={TASK_RENAME_TITLE}
      icon={TASK_RENAME_ICON}
      initialTitle={initialTitle}
      inputTitle={inputTitle}
      submitLabel={pending ? EDIT_COPY.retry : undefined}
      readOnly={Boolean(pending)}
      renderOptions={renderOptions}
      failedMessage={failed}
      save={save}
      onClose={onClose}
    />
  );
}
