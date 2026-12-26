import type { ChangeEvent, KeyboardEventHandler, MouseEventHandler } from "react";
import { BUTTON_TYPE, CHECKBOX_TYPE, IMAGE_ROLE, OMIT_FROM_TAB_ORDER, TRUE_STRING } from "../../../../shared/lib/dom";
import { RECURRING_TASK_LABEL } from "../task-session.constants";
import { LABEL_COLON, LABEL_SEPARATOR, SPACE } from "../../../../shared/lib";
import { ActionButton, CHECK_ICON, Icon } from "../../../../shared/ui";
import { CopyNotePathButton } from "../CopyNotePathButton";
import { NoteLink, type OpenNote } from "../NoteLink";
import { dayMonthText } from "../calendar-format";
import { ProjectIcon } from "../ProjectIcon";
import { TaskActionsMenu } from "../TaskActionsMenu";
import type { LinkedTask } from "../../model/linked-tasks";
import { HISTORY_COPY, type RequestTaskHistory } from "../../model/task-history";
import type { SetCompleted } from "../../model/task-completion";
import { isEditableTask, type EditableTask } from "../../model/task-edit";
import { RETURN_TO_PROJECT_ICON } from "../../model/task-move";
import { NOTE_PATH_COPY, type CopyTaskPath } from "../../model/task-note-path";
import { COPY, ICONS, REORDER_KEY_SHORTCUTS } from "./constants";

const { checkbox, moveToToday, returnToProject, actions, reorder, reorderHint } = COPY;
const { grip, up, repeat } = ICONS;
const { action } = NOTE_PATH_COPY;
const { finishTransfer, action: transferToHistory } = HISTORY_COPY;

export type TaskFromButton = (task: EditableTask, control: HTMLButtonElement) => void;

export function Task({
  task, today: isToday, showGrip: isGripVisible, onOpenNote, onSetCompleted, onMoveTask, onRenameTask, onTransferTask, onArchiveTask,
  onReorderByKey, onTaskMarked, onDuplicateTask, onCopyTaskPath, onRequestHistory,
}: {
  task: LinkedTask;
  today: boolean;
  showGrip: boolean;
  onOpenNote: OpenNote;
  onSetCompleted?: SetCompleted;
  onMoveTask?: TaskFromButton;
  onRenameTask?: TaskFromButton;
  onDuplicateTask?: TaskFromButton;
  onCopyTaskPath?: CopyTaskPath;
  onTransferTask?: TaskFromButton;
  onArchiveTask?: TaskFromButton;
  onRequestHistory?: RequestTaskHistory;
  onReorderByKey?: KeyboardEventHandler<HTMLButtonElement>;
  onTaskMarked: (control: HTMLInputElement) => void;
}) {
  const {
    completed: isCompleted, completedAt, project, projectEmoji, title, notePath, line, isHistoryTransferPending, isRecurring,
  } = task;
  const editableTask = isEditableTask(task) ? task : undefined;
  const mutableTask = isHistoryTransferPending ? undefined : editableTask;
  const isCompletionEnabled = Boolean(mutableTask && onSetCompleted);
  const isGripRendered = isGripVisible && Boolean(editableTask);
  const isReorderEnabled = isGripRendered && Boolean(onReorderByKey);
  const reorderTabIndex = isReorderEnabled ? undefined : OMIT_FROM_TAB_ORDER;
  const isTitleDraggable = isReorderEnabled ? false : undefined;
  const checkboxLabel = `${checkbox}${LABEL_SEPARATOR}${title}`;
  const reorderLabel = `${reorder}${LABEL_SEPARATOR}${title}`;
  const moveAction = isToday ? returnToProject : moveToToday;
  const moveLabel = `${moveAction}${LABEL_SEPARATOR}${title}`;
  const actionsLabel = `${actions}${LABEL_SEPARATOR}${title}`;
  const moveIcon = isToday ? RETURN_TO_PROJECT_ICON : up;
  const move: MouseEventHandler<HTMLButtonElement> | undefined = editableTask && onMoveTask && !isCompleted
    ? ({ currentTarget }) => onMoveTask(editableTask, currentTarget)
    : undefined;
  const rename = bindAction(onRenameTask);
  const duplicate = bindAction(onDuplicateTask, editableTask);
  const transfer = bindAction(onTransferTask);
  const archive = bindAction(onArchiveTask);
  const moveToHistory = isCompleted && onRequestHistory
    ? (control: HTMLButtonElement) => onRequestHistory(control, task)
    : undefined;
  const copyLabel = `${action}${LABEL_SEPARATOR}${title}`;
  const completionDate = isCompleted && completedAt ? dayMonthText(completedAt) : undefined;
  const historyLabel = isHistoryTransferPending ? finishTransfer : transferToHistory;

  function bindAction(action?: TaskFromButton, target = mutableTask) {
    if (target && action) return (control: HTMLButtonElement) => action(target, control);
  }

  function renderFinishTransfer() {
    if (!isHistoryTransferPending) return null;
    return (
      <button
        type={BUTTON_TYPE}
        className="pfa-control pfa-finish-transfer"
        disabled={!moveToHistory}
        onClick={({ currentTarget }) => moveToHistory?.(currentTarget)}
      >
        {finishTransfer}
      </button>
    );
  }

  function changeCompletion({ currentTarget }: ChangeEvent<HTMLInputElement>) {
    if (!mutableTask || !onSetCompleted) return;
    const { checked: isChecked } = currentTarget;
    if (isChecked) onTaskMarked(currentTarget);
    void onSetCompleted(mutableTask, isChecked);
  }

  function renderProjectPrefix() {
    if (!isToday || !project) return null;
    return (
      <>
        <ProjectIcon emoji={projectEmoji} />
        <strong className="pfa-task-project">{project}{LABEL_COLON}</strong>{SPACE}
      </>
    );
  }

  function renderGrip() {
    if (!isGripRendered) return <span className="pfa-task-grip" aria-hidden={TRUE_STRING} />;
    return (
      <button
        type={BUTTON_TYPE}
        className="pfa-task-grip"
        aria-label={reorderLabel}
        aria-keyshortcuts={REORDER_KEY_SHORTCUTS}
        aria-disabled={!isReorderEnabled}
        tabIndex={reorderTabIndex}
        title={reorderHint}
        onKeyDown={onReorderByKey}
      >
        <Icon name={grip} />
      </button>
    );
  }

  return (
    <li className="pfa-task" data-completed={isCompleted} data-task-line={line} data-task-path={notePath} tabIndex={OMIT_FROM_TAB_ORDER}>
      {renderGrip()}
      <label className="pfa-task-mark">
        <input
          type={CHECKBOX_TYPE}
          aria-label={checkboxLabel}
          checked={isCompleted}
          disabled={!isCompletionEnabled}
          onChange={changeCompletion}
        />
        {isCompleted && <Icon name={CHECK_ICON} />}
      </label>
      <span className="pfa-task-label">
        {renderProjectPrefix()}
        <span className="pfa-task-title">
          <NoteLink note={task} onOpenNote={onOpenNote} draggable={isTitleDraggable} />
        </span>
        <CopyNotePathButton label={copyLabel} note={task} onCopyPath={onCopyTaskPath} />
        {isRecurring && (
          <span className="pfa-session-tag" role={IMAGE_ROLE} aria-label={RECURRING_TASK_LABEL} title={RECURRING_TASK_LABEL}>
            <Icon name={repeat} />
          </span>
        )}
        {completionDate && (
          <>
            <span className="pfa-done-date-prefix">{checkbox}{SPACE}</span>
            <time className="pfa-done-date" dateTime={completedAt}>{completionDate}</time>
          </>
        )}
        {renderFinishTransfer()}
      </span>
      <div className="pfa-task-actions">
        {!isCompleted && <ActionButton label={moveLabel} icon={moveIcon} data-task-path={notePath} onClick={move} />}
        <TaskActionsMenu
          label={actionsLabel} onRename={rename} onDuplicate={duplicate} onTransfer={transfer} onArchive={archive}
          historyLabel={isCompleted ? historyLabel : undefined} onHistory={moveToHistory}
        />
      </div>
    </li>
  );
}
