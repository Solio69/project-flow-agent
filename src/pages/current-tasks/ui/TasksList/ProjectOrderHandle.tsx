import { useId, useRef, useState, type KeyboardEvent } from "react";
import { BUTTON_TYPE, FOCUS_WITHOUT_SCROLL, KEYBOARD_KEY } from "../../../../shared/lib/dom";
import { Icon } from "../../../../shared/ui";
import { focusTaskControl } from "../task-focus";
import { REORDER_KEY_SHORTCUTS } from "../Task/constants";
import { PROJECT_ORDER_COPY, PROJECT_ORDER_ICONS } from "./constants";

const { grip, drag, up, down } = PROJECT_ORDER_COPY;
const { arrowUp, arrowDown, escape } = KEYBOARD_KEY;

export function ProjectOrderHandle({ title, canMoveUp, canMoveDown, isBusy, onMove }: {
  title: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isBusy: boolean;
  onMove: (step: number, control: HTMLButtonElement) => void;
}) {
  const control = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [isOpen, setOpen] = useState(false);

  function move(step: number) {
    if (isBusy || !control.current || (step < 0 ? !canMoveUp : !canMoveDown)) return;
    setOpen(false);
    focusTaskControl(control.current, FOCUS_WITHOUT_SCROLL);
    onMove(step, control.current);
  }

  function handleKey(event: KeyboardEvent<HTMLSpanElement>) {
    const { key } = event;
    if (key === escape && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      focusTaskControl(control.current, FOCUS_WITHOUT_SCROLL);
    }
    if (event.target !== control.current || (key !== arrowUp && key !== arrowDown)) return;
    event.preventDefault();
    move(key === arrowUp ? -1 : 1);
  }

  return (
    <span className="pfa-project-order" onKeyDown={handleKey} onBlur={({ currentTarget, relatedTarget }) => {
      if (!currentTarget.contains(relatedTarget)) setOpen(false);
    }}>
      <button
        ref={control}
        type={BUTTON_TYPE}
        className="pfa-project-grip"
        aria-label={grip(title)}
        aria-keyshortcuts={REORDER_KEY_SHORTCUTS}
        aria-disabled={isBusy}
        aria-expanded={isOpen && !isBusy}
        aria-controls={isOpen && !isBusy ? id : undefined}
        title={drag}
        onClick={() => { if (!isBusy) setOpen(!isOpen); }}
      >
        <Icon name={PROJECT_ORDER_ICONS.grip} />
      </button>
      {isOpen && !isBusy && (
        <span className="pfa-project-order-actions" id={id} role="group" aria-label={grip(title)}>
          <button type={BUTTON_TYPE} disabled={!canMoveUp} onClick={() => move(-1)}><Icon name={PROJECT_ORDER_ICONS.up} />{up}</button>
          <button type={BUTTON_TYPE} disabled={!canMoveDown} onClick={() => move(1)}><Icon name={PROJECT_ORDER_ICONS.down} />{down}</button>
        </span>
      )}
    </span>
  );
}
