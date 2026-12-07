import { useId, useRef, useState, type FormEvent } from "react";
import { CLOSE_LABEL, EMPTY_STRING } from "../../../../../shared/lib";
import { ALERT_ROLE, SUBMIT_TYPE } from "../../../../../shared/lib/dom";
import { ActionButton, CLOSE_ICON, Icon } from "../../../../../shared/ui";
import { DISBAND_TODAY_COPY, RETURN_TO_PROJECT_ICON, type DisbandToday } from "../../../model/task-move";
import { useTaskDialog } from "../use-task-dialog";

const { title, detail, submit, saving, failed } = DISBAND_TODAY_COPY;

export function DisbandTodayDialog({ disbandToday, onClose }: {
  disbandToday?: DisbandToday;
  onClose: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const isSubmitting = useRef(false);
  const { close, requestClose, dialogProps } = useTaskDialog(onClose, isSubmitting, closeButton);
  const headingId = useId();
  const detailId = useId();
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState(EMPTY_STRING);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting.current || !disbandToday) return;
    isSubmitting.current = true;
    setIsBusy(true);
    setMessage(EMPTY_STRING);
    try {
      const result = await disbandToday();
      if (result.ok) return close();
      setMessage(result.message);
    } catch {
      setMessage(failed);
    } finally {
      isSubmitting.current = false;
      setIsBusy(false);
    }
  }

  return (
    <dialog className="pfa-create-dialog" aria-labelledby={headingId} aria-describedby={detailId} {...dialogProps}>
      <form onSubmit={handleSubmit}>
        <header className="pfa-create-heading">
          <Icon name={RETURN_TO_PROJECT_ICON} />
          <h2 id={headingId}>{title}</h2>
          <ActionButton ref={closeButton} label={CLOSE_LABEL} icon={CLOSE_ICON} onClick={isBusy ? undefined : requestClose} />
        </header>
        <div className="pfa-create-fields">
          <p id={detailId}>{detail}</p>
          {message && <p className="pfa-create-error" role={ALERT_ROLE}>{message}</p>}
        </div>
        <footer className="pfa-create-actions">
          <button type={SUBMIT_TYPE} className="pfa-control pfa-archive-confirm" disabled={isBusy || !disbandToday}>
            {isBusy ? saving : submit}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
