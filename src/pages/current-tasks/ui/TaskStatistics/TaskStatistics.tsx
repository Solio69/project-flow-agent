import { useId, type Ref } from "react";
import { OMIT_FROM_TAB_ORDER } from "../../../../shared/lib/dom";
import type { TasksSnapshot } from "../../model/linked-tasks";
import { calculateTaskStatistics, type StatisticsProject } from "../../model/task-statistics";
import { HISTORY_COPY } from "../../model/task-history";
import { periodText } from "../calendar-format";
import { projectAppearance } from "../project-appearance";
import { StatisticsPie } from "./StatisticsPie";
import { StatisticsValues } from "./StatisticsValues";
import { PERCENT_SCALE, STATISTICS_COPY } from "./constants";

const { heading, allTasks, progress, projects, taken, empty, invalidPeriod, unavailable } = STATISTICS_COPY;

export function TaskStatistics({ document, headingRef }: {
  document?: TasksSnapshot;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const headingId = useId();
  const progressId = useId();
  const projectsId = useId();
  const { period, isPeriodEmpty, hasDuplicatePeriodFields } = document ?? {};
  const isInvalidPeriod = Boolean(document && (hasDuplicatePeriodFields || (!period && !isPeriodEmpty)));
  const stats = document && !isInvalidPeriod && !document.isHistoryUnavailable &&
    calculateTaskStatistics(document.groups, period, document.historyGroups);
  const periodLabel = document && !isInvalidPeriod ? (period ? periodText(period) : allTasks) : undefined;
  const message = document?.isHistoryUnavailable ? HISTORY_COPY.statisticsUnavailable :
    document ? (isInvalidPeriod ? invalidPeriod : empty) : unavailable;

  function renderBar({ key, title, path, emoji, total, completed, progress }: StatisticsProject) {
    const appearance = projectAppearance(path);
    const width = `${progress * PERCENT_SCALE}%`;
    return (
      <li key={key ?? title} data-project-tone={appearance?.tone}>
        <StatisticsValues title={title} amount={completed} total={total} emoji={emoji} project />
        <div className="pfa-stats-track" aria-hidden>
          <div className="pfa-stats-fill" style={{ width }} />
        </div>
      </li>
    );
  }

  function renderCharts() {
    if (!stats || !stats.total) return <p className="pfa-stats-card pfa-stats-empty">{message}</p>;
    return (
      <div className="pfa-stats-charts">
        <section className="pfa-stats-card" aria-labelledby={progressId}>
          <h3 id={progressId}>{progress}</h3>
          <StatisticsPie {...stats} />
        </section>
        <section className="pfa-stats-card" aria-labelledby={projectsId}>
          <h3 id={projectsId}>{projects}</h3>
          <p className="pfa-stats-caption">{taken}</p>
          <ul>{stats.projects.map(renderBar)}</ul>
        </section>
      </div>
    );
  }

  return (
    <section className="pfa-statistics" aria-labelledby={headingId}>
      <header className="pfa-stats-header">
        <h2 className="pfa-stats-title" ref={headingRef} id={headingId} tabIndex={OMIT_FROM_TAB_ORDER}>{heading}</h2>
        {periodLabel && <p className="pfa-stats-period">{periodLabel}</p>}
      </header>
      {renderCharts()}
    </section>
  );
}
