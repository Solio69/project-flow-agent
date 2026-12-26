import { useId, useLayoutEffect, useRef, useState } from "react";
import { ALERT_ROLE, FOCUS_WITHOUT_SCROLL, OMIT_FROM_TAB_ORDER, STATUS_ROLE } from "../../../../shared/lib/dom";
import { LABEL_SEPARATOR } from "../../../../shared/lib";
import { ActionButton, Icon } from "../../../../shared/ui";
import type { TaskPeriod } from "../../model/types";
import type { ChangePeriod } from "../../model/task-period";
import { HISTORY_NO_DATE } from "../../model/task-history/constants";
import { HISTORY_COPY, type CleanCompleted } from "../../model/task-history";
import { groupHistoryForView, type HistoryViewTask } from "../../model/task-history/history-view";
import { isKindReady, taskReadStatus, type CurrentTasksState } from "../../model/view-state";
import { CURRENT_TASKS_STATE } from "../../model/view-state.constants";
import { FULL_DATE, MONTH_NAME } from "../calendar-format";
import { taskCountText } from "../task-count";
import { NoteLink } from "../NoteLink";
import { PeriodControl } from "../PeriodControl";
import { ProjectIcon } from "../ProjectIcon";
import { TaskHistoryDialog } from "../dialogs/TaskHistoryDialog";
import { TASK_ARCHIVE_ICON } from "../../model/task-archive";
import { focusTaskControl, focusTaskElement } from "../task-focus";
import { COPY, FIRST_DAY_OF_MONTH, ICONS, TOP_SCROLL, YEAR_LENGTH } from "./constants";
import { findHistoryLink, getOpenHistoryMonths, restoreHistoryMonths, type HistoryPosition, type OpenHistoryNote } from "./history-position";

const { clean } = HISTORY_COPY;

type HistoryEntry = Pick<HistoryViewTask["task"], "line" | "title">;
type OpenHistoryEntry = (link: string, forceNewTab: boolean | undefined, entry: HistoryEntry) => Promise<void>;

function monthLabel(month: string) {
  const [first, ...rest] = MONTH_NAME.format(new Date(`${month}-${FIRST_DAY_OF_MONTH}`));
  return `${first.toUpperCase()}${rest.join("")} ${month.slice(0, YEAR_LENGTH)}`;
}

function HistoryRows({ entries, onOpenEntry }: { entries: HistoryViewTask[]; onOpenEntry: OpenHistoryEntry }) {
  return (
    <ul className="pfa-history-rows" role="list">
      {entries.map(({ task, project, emoji }) => (
        <li key={task.line} className="pfa-history-task" data-history-line={task.line}>
          <ProjectIcon emoji={emoji} />
          <span>
            <span className="pfa-history-project">{project}{LABEL_SEPARATOR}</span>
            <NoteLink note={task} onOpenNote={(link, forceNewTab) => onOpenEntry(link, forceNewTab, task)} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function HistoryDays({ days, heading: Heading, onOpenEntry }: {
  days: ReturnType<typeof groupHistoryForView>["days"];
  heading: "h3" | "h4";
  onOpenEntry: OpenHistoryEntry;
}) {
  return days.map(({ date, tasks }) => (
    <section key={date} className="pfa-history-day">
      <Heading className="pfa-history-day-heading"><time dateTime={date}>{FULL_DATE.format(new Date(date))}</time></Heading>
      <HistoryRows entries={tasks} onOpenEntry={onOpenEntry} />
    </section>
  ));
}

export function TaskHistory({ state, period, position, scrollContainer, onChangePeriod, onOpenNote, onBack, onCleanCompleted }: {
  state: CurrentTasksState;
  period?: TaskPeriod;
  position?: HistoryPosition;
  scrollContainer: HTMLElement;
  onChangePeriod: ChangePeriod;
  onOpenNote: OpenHistoryNote;
  onBack: () => void;
  onCleanCompleted?: CleanCompleted;
}) {
  const headingId = useId();
  const [isCleanupOpen, setCleanupOpen] = useState(false);
  const cleanupControl = useRef<HTMLButtonElement>(null);
  const page = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const hasRestoredPosition = useRef(false);
  const isLoading = state.kind === CURRENT_TASKS_STATE.loading;

  useLayoutEffect(() => {
    if (hasRestoredPosition.current || (position && isLoading)) return;
    hasRestoredPosition.current = true;
    if (position?.openMonths) restoreHistoryMonths(page.current, position.openMonths);
    scrollContainer.scrollTop = position?.scrollTop ?? TOP_SCROLL;
    const link = position?.focus && findHistoryLink(page.current, position.focus);
    if (!focusTaskElement(link, FOCUS_WITHOUT_SCROLL)) focusTaskElement(heading.current, FOCUS_WITHOUT_SCROLL);
  }, [isLoading, position, scrollContainer]);

  const openEntry: OpenHistoryEntry = (link, forceNewTab, { line, title }) =>
    onOpenNote(link, forceNewTab, { line, title, openMonths: getOpenHistoryMonths(page.current) });

  function handleCleanupClose() {
    setCleanupOpen(false);
    focusTaskControl(cleanupControl.current, FOCUS_WITHOUT_SCROLL);
  }

  function renderRecords() {
    if (!isKindReady(state)) {
      const { role, message } = taskReadStatus(state);
      return <p className="pfa-history-empty" role={role}>{message}</p>;
    }
    const { document } = state;
    if (document.isHistoryUnavailable) return <p className="pfa-history-empty" role={ALERT_ROLE}>{COPY.unavailable}</p>;
    const { days, months, undated } = groupHistoryForView(document.historyGroups ?? [], period);
    const isEmpty = !days.length && !months.length && !undated.length;
    if (isEmpty) return <p className="pfa-history-empty" role={STATUS_ROLE}>{period ? COPY.emptyPeriod : COPY.empty}</p>;
    if (period) return <HistoryDays days={days} heading="h3" onOpenEntry={openEntry} />;
    return (
      <>
        {months.map(({ month, days, withoutDay, taskCount }, index) => (
          <details key={month} className="pfa-history-month" data-history-month={month} open={index === 0}>
            <summary>
              <Icon name={ICONS.disclosure} />
              <span>{monthLabel(month)}</span>
              <span className="pfa-history-count">{taskCountText(taskCount)}</span>
            </summary>
            <div className="pfa-history-month-days">
              <HistoryDays days={days} heading="h4" onOpenEntry={openEntry} />
              {withoutDay.length > 0 && <div className="pfa-history-day"><HistoryRows entries={withoutDay} onOpenEntry={openEntry} /></div>}
            </div>
          </details>
        ))}
        {undated.length > 0 && (
          <section className="pfa-history-undated">
            <h3 className="pfa-history-day-heading">{HISTORY_NO_DATE}</h3>
            <HistoryRows entries={undated} onOpenEntry={openEntry} />
          </section>
        )}
      </>
    );
  }

  return (
    <section className="pfa-task-history" ref={page} aria-labelledby={headingId}>
      <header className="pfa-history-header">
        <div className="pfa-page-heading pfa-history-heading">
          <ActionButton label={COPY.back} icon={ICONS.back} onClick={onBack} />
          <h2 id={headingId} ref={heading} tabIndex={OMIT_FROM_TAB_ORDER}>{COPY.history}</h2>
        </div>
        <PeriodControl period={period} isPeriodEditable onChangePeriod={onChangePeriod} />
        <ActionButton ref={cleanupControl} label={clean} icon={TASK_ARCHIVE_ICON} showLabel
          onClick={onCleanCompleted ? () => setCleanupOpen(true) : undefined} />
      </header>
      {renderRecords()}
      {isCleanupOpen && <TaskHistoryDialog isCleaning onConfirm={onCleanCompleted} onClose={handleCleanupClose} />}
    </section>
  );
}
