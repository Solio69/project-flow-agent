import { useId, type ChangeEvent } from "react";
import {
  BUTTON_TYPE, CHECKBOX_TYPE, GROUP_ROLE, POLITE_LIVE, SWITCH_ROLE, TRUE_STRING,
} from "../../../../../shared/lib/dom";
import type { TaskPeriod } from "../../../model/types";
import { periodText } from "../../calendar-format";
import { RECURRING_TASK_LABEL } from "../../task-session.constants";
import { MIN_SESSION_COUNT } from "../../../model/task-create";
import { SESSION_COPY } from "./constants";

const { title, empty, amount, decrease, increase, countLabel, minus, plus } = SESSION_COPY;
export type SessionSettings = { isEnabled: boolean; count: number };

export function SessionOptions({
  value: { isEnabled, count }, period, isDisabled, isSingleSession = false, impact, onChange,
}: {
  value: SessionSettings;
  period?: TaskPeriod;
  isDisabled: boolean;
  isSingleSession?: boolean;
  impact?: string;
  onChange: (value: SessionSettings) => void;
}) {
  const settingsId = useId();
  const isMinimum = count <= MIN_SESSION_COUNT;
  const range = period ? periodText(period) : empty;
  const handleToggle = ({ currentTarget }: ChangeEvent<HTMLInputElement>) =>
    onChange({ isEnabled: currentTarget.checked, count });
  const decrement = () => onChange({ isEnabled, count: count - 1 });
  const increment = () => onChange({ isEnabled, count: count + 1 });

  function renderCount() {
    if (isSingleSession) return null;
    return (
      <div className="pfa-session-settings" id={settingsId} hidden={!isEnabled}>
        <div>
          <strong>{title}</strong>
          <p>{range}</p>
        </div>
        <div className="pfa-stepper" role={GROUP_ROLE} aria-label={amount}>
          <button type={BUTTON_TYPE} aria-label={decrease} disabled={isMinimum} onClick={decrement}>{minus}</button>
          <output aria-live={POLITE_LIVE} aria-label={countLabel}>{count}</output>
          <button type={BUTTON_TYPE} aria-label={increase} onClick={increment}>{plus}</button>
        </div>
      </div>
    );
  }

  return (
    <fieldset className="pfa-series-options" disabled={isDisabled}>
      <label className="pfa-series-toggle">
        <span>{RECURRING_TASK_LABEL}</span>
        <input
          type={CHECKBOX_TYPE}
          role={SWITCH_ROLE}
          aria-controls={isSingleSession ? undefined : settingsId}
          checked={isEnabled}
          onChange={handleToggle}
        />
        <span className="pfa-switch-track" aria-hidden={TRUE_STRING} />
      </label>
      {renderCount()}
      {impact && <p className="pfa-edit-impact" aria-live={POLITE_LIVE}>{impact}</p>}
    </fieldset>
  );
}
