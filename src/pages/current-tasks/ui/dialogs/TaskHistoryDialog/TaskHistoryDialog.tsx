import { useId, useRef, useState, type FormEvent } from "react";
import { CLOSE_LABEL } from "../../../../../shared/lib";
import { ALERT_ROLE, SUBMIT_TYPE } from "../../../../../shared/lib/dom";
import { ActionButton, CLOSE_ICON, Icon } from "../../../../../shared/ui";
import type { CleanCompleted, HistoryFailure, HistorySelection, MoveToHistory } from "../../../model/task-history";
import { useTaskDialog } from "../use-task-dialog";
import { BULK_TRANSFER_DIALOG, CLEANUP_DIALOG, finishTransferDialog, singleTransferDialog } from "./constants";

type HistoryAction =
  | { isCleaning: true; task?: never; onConfirm?: CleanCompleted }
  | { isCleaning?: false; task?: HistorySelection; onConfirm?: MoveToHistory };

function dialogContent(isCleaning: boolean, task?: HistorySelection) {
  if (isCleaning) return CLEANUP_DIALOG;
  if (!task) return BULK_TRANSFER_DIALOG;
  const { title, isHistoryTransferPending } = task;
  return isHistoryTransferPending ? finishTransferDialog(title) : singleTransferDialog(title);
}

export function TaskHistoryDialog({ task, onConfirm, onClose, isCleaning = false }: HistoryAction & { onClose: () => void }) {
  const { icon, title, detail, submit, progress, success, remaining, failed } = dialogContent(isCleaning, task);
  const closeButton = useRef<HTMLButtonElement>(null);
  const isSubmitting = useRef(false);
  const { close, requestClose, dialogProps } = useTaskDialog(onClose, isSubmitting, closeButton);
  const headingId = useId();
  const detailId = useId();
  const [isBusy, setIsBusy] = useState(false);
  const [movedCount, setMovedCount] = useState(0);
  const [failures, setFailures] = useState<HistoryFailure[]>([]);
  const isSubmitDisabled = isBusy || !onConfirm;
  const submitLabel = isBusy ? progress : submit;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting.current || !onConfirm) return;
    isSubmitting.current = true;
    setIsBusy(true);
    try {
      const { moved, failures: remainingTasks } = await onConfirm(task);
      if (!remainingTasks.length) return close();
      setMovedCount((count) => count + moved);
      setFailures(remainingTasks);
    } catch {
      setFailures([{ title: task?.title ?? title, message: failed }]);
    } finally {
      isSubmitting.current = false;
      setIsBusy(false);
    }
  }

  function renderFailure({ title, message }: HistoryFailure, index: number) {
    return <li key={index}><strong>{title}</strong> {message}</li>;
  }

  function renderFailures() {
    if (!failures.length) return null;
    const result = success(movedCount);
    return (
      <div className="pfa-history-failures" role={ALERT_ROLE}>
        <p>{result} {remaining}</p>
        <ul>{failures.map(renderFailure)}</ul>
      </div>
    );
  }

  return (
    <dialog className="pfa-create-dialog" aria-labelledby={headingId} aria-describedby={detailId} {...dialogProps}>
      <form onSubmit={handleSubmit}>
        <header className="pfa-create-heading">
          <Icon name={icon} />
          <h2 id={headingId}>{title}</h2>
          <ActionButton ref={closeButton} label={CLOSE_LABEL} icon={CLOSE_ICON} onClick={isBusy ? undefined : requestClose} />
        </header>
        <div className="pfa-create-fields">
          <p id={detailId}>{detail}</p>
          {renderFailures()}
        </div>
        <footer className="pfa-create-actions">
          <button
            type={SUBMIT_TYPE}
            className={isCleaning ? "pfa-control pfa-archive-confirm" : "pfa-control pfa-history-confirm"}
            disabled={isSubmitDisabled}
          >
            {submitLabel}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
