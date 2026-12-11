import { useId, useRef, useState, type FormEvent } from "react";
import { CLOSE_LABEL } from "../../../../../shared/lib";
import { ALERT_ROLE, SUBMIT_TYPE } from "../../../../../shared/lib/dom";
import { ActionButton, CLOSE_ICON, Icon } from "../../../../../shared/ui";
import { HISTORY_COPY, HISTORY_ICON, type HistoryFailure, type HistorySelection, type MoveToHistory } from "../../../model/task-history";
import { useTaskDialog } from "../use-task-dialog";

const { bulkTitle, singleTitle, bulkDetail, singleDetail, submit, progress, success, remaining, failed } = HISTORY_COPY;

export function TaskHistoryDialog({ task, moveToHistory, onClose }: {
  task?: HistorySelection;
  moveToHistory?: MoveToHistory;
  onClose: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const isSubmitting = useRef(false);
  const { close, requestClose, dialogProps } = useTaskDialog(onClose, isSubmitting, closeButton);
  const headingId = useId();
  const detailId = useId();
  const [isBusy, setIsBusy] = useState(false);
  const [movedCount, setMovedCount] = useState(0);
  const [failures, setFailures] = useState<HistoryFailure[]>([]);
  const title = task ? singleTitle : bulkTitle;
  const detail = task ? singleDetail(task.title) : bulkDetail;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting.current || !moveToHistory) return;
    isSubmitting.current = true;
    setIsBusy(true);
    try {
      const { moved, failures: remainingTasks } = await moveToHistory(task);
      if (!remainingTasks.length) return close();
      setMovedCount((count) => count + moved);
      setFailures(remainingTasks);
    } catch {
      setFailures([{ title: task?.title ?? bulkTitle, message: failed }]);
    } finally {
      isSubmitting.current = false;
      setIsBusy(false);
    }
  }

  function renderFailure({ title, message }: HistoryFailure, index: number) {
    return <li key={index}><strong>{title}</strong> {message}</li>;
  }

  return (
    <dialog className="pfa-create-dialog" aria-labelledby={headingId} aria-describedby={detailId} {...dialogProps}>
      <form onSubmit={handleSubmit}>
        <header className="pfa-create-heading">
          <Icon name={HISTORY_ICON} />
          <h2 id={headingId}>{title}</h2>
          <ActionButton ref={closeButton} label={CLOSE_LABEL} icon={CLOSE_ICON} onClick={isBusy ? undefined : requestClose} />
        </header>
        <div className="pfa-create-fields">
          <p id={detailId}>{detail}</p>
          {failures.length > 0 && (
            <div className="pfa-history-failures" role={ALERT_ROLE}>
              <p>{success(movedCount)} {remaining}</p>
              <ul>{failures.map(renderFailure)}</ul>
            </div>
          )}
        </div>
        <footer className="pfa-create-actions">
          <button type={SUBMIT_TYPE} className="pfa-control pfa-history-confirm" disabled={isBusy || !moveToHistory}>
            {isBusy ? progress : submit}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
