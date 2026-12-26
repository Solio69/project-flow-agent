import type { IconName } from "obsidian";
import { useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { ALERT_ROLE, SUBMIT_TYPE } from "../../../../../shared/lib/dom";
import { CLOSE_ICON, ActionButton, Icon } from "../../../../../shared/ui";
import { CLOSE_LABEL, EMPTY_STRING, SPACE } from "../../../../../shared/lib";
import { TASK_CREATE_COPY, TASK_TITLE_LIMIT, taskTitleLength } from "../../../model/task-create";
import { ProjectIcon } from "../../ProjectIcon";
import { useTaskDialog } from "../use-task-dialog";
import { COPY } from "./constants";

export type TaskNameProject = { title: string; emoji?: string };
export type TaskNameOptions = { isDisabled: boolean; title: string; changeTitle: (value: string) => void };
type TaskNameSave = (
  title: string,
) => Promise<{ ok: true; taskPath: string } | { ok: false; message: string }>;
const { field, placeholder, save: saveLabel, saving } = COPY;
const { titleTooLong } = TASK_CREATE_COPY;

function moveCaretToEnd(input: HTMLInputElement) {
  const end = input.value.length;
  input.setSelectionRange(end, end);
}

export function TaskNameDialog({
  project: { title: projectName, emoji },
  heading,
  icon,
  initialTitle = EMPTY_STRING,
  submitLabel = saveLabel,
  failedMessage,
  readOnly: isReadOnly = false,
  isTitleTaken,
  inputTitle,
  renderOptions,
  save,
  onClose,
}: {
  project: TaskNameProject;
  heading: string;
  icon: IconName;
  initialTitle?: string;
  submitLabel?: string;
  failedMessage: string;
  readOnly?: boolean;
  isTitleTaken?: (title: string) => boolean;
  inputTitle?: (value: string) => string;
  renderOptions?: (options: TaskNameOptions) => ReactNode;
  save?: TaskNameSave;
  onClose: (taskPath?: string) => void;
}) {
  const nameInput = useRef<HTMLInputElement>(null);
  const isSubmitting = useRef(false);
  const { close, requestClose, dialogProps } = useTaskDialog(
    onClose,
    isSubmitting,
    nameInput,
    moveCaretToEnd,
  );
  const headingId = useId();
  const nameId = useId();
  const countId = useId();
  const messageId = useId();
  const [taskTitle, setTaskTitle] = useState(initialTitle);
  const [message, setMessage] = useState(EMPTY_STRING);
  const [isBusy, setIsBusy] = useState(false);
  const action = isBusy ? saving : submitLabel;
  const titleLength = taskTitleLength(inputTitle ? inputTitle(taskTitle) : taskTitle);
  const isOverLimit = titleLength > TASK_TITLE_LIMIT;
  const feedback = isOverLimit ? titleTooLong : message;
  const description = feedback ? `${countId}${SPACE}${messageId}` : countId;
  const isTaken = isTitleTaken?.(taskTitle);
  const isTitleReadOnly = isBusy || isReadOnly;
  const isSubmitDisabled = isBusy || !save || !titleLength || isOverLimit || isTaken;

  function changeTitle(value: string) {
    setTaskTitle(value);
    setMessage(EMPTY_STRING);
  }

  const handleTitleChange = ({ currentTarget }: ChangeEvent<HTMLInputElement>) => changeTitle(currentTarget.value);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting.current || isSubmitDisabled || !save) return;
    isSubmitting.current = true;
    setIsBusy(true);
    setMessage(EMPTY_STRING);
    try {
      const result = await save(taskTitle);
      if (result.ok) return close(result.taskPath);

      const { message: errorMessage } = result;
      setMessage(errorMessage);
    } catch {
      setMessage(failedMessage);
    } finally {
      isSubmitting.current = false;
      setIsBusy(false);
    }
  }

  return (
    <dialog
      className="pfa-create-dialog"
      aria-labelledby={headingId}
      {...dialogProps}
    >
      <form onSubmit={handleSubmit}>
        <header className="pfa-create-heading">
          <Icon name={icon} />
          <h2 id={headingId}>{heading}</h2>
          <ActionButton
            label={CLOSE_LABEL}
            icon={CLOSE_ICON}
            onClick={isBusy ? undefined : requestClose}
          />
        </header>
        <div className="pfa-create-fields">
          <p className="pfa-create-project">
            <ProjectIcon emoji={emoji} />
            <span>{projectName}</span>
          </p>
          <div className="pfa-task-name">
            <input
              id={nameId}
              ref={nameInput}
              value={taskTitle}
              placeholder={placeholder}
              aria-describedby={description}
              aria-invalid={Boolean(feedback) || undefined}
              readOnly={isTitleReadOnly}
              onChange={handleTitleChange}
            />
            <div className="pfa-task-name-meta">
              <label htmlFor={nameId}>{field}</label>
              <span id={countId} className="pfa-task-name-count" data-over-limit={isOverLimit || undefined}>
                {COPY.count(titleLength, TASK_TITLE_LIMIT)}
              </span>
            </div>
            {feedback && (
              <p className="pfa-task-name-error" id={messageId} role={ALERT_ROLE}>
                {feedback}
              </p>
            )}
          </div>
          {renderOptions?.({ isDisabled: isTitleReadOnly, title: taskTitle, changeTitle })}
        </div>
        <footer className="pfa-create-actions">
          <button
            type={SUBMIT_TYPE}
            className="pfa-control"
            disabled={isSubmitDisabled}
          >
            {action}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
