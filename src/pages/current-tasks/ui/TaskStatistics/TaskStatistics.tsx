import { useId, type Ref } from "react";
import { BUTTON_TYPE, OMIT_FROM_TAB_ORDER } from "../../../../shared/lib/dom";
import { Icon } from "../../../../shared/ui";
import type { TasksSnapshot } from "../../model/linked-tasks";
import { calculateTaskStatistics, type StatisticsProject } from "../../model/task-statistics";
import { periodText } from "../PeriodControl/format";
import { projectAppearance } from "../project-appearance";
import { StatisticsPie } from "./StatisticsPie";
import { StatisticsValues } from "./StatisticsValues";
import { PERCENT_SCALE, STATISTICS_COPY, STATISTICS_ICONS } from "./constants";

const { heading, back, allTasks, progress, projects: projectsLabel, taken, empty, invalidPeriod, unavailable } = STATISTICS_COPY;

export function TaskStatistics({ document, headingRef, listId, onBack }: {
  document?: TasksSnapshot;
  headingRef: Ref<HTMLHeadingElement>;
  listId: string;
  onBack: () => void;
}) {
  const headingId = useId();
  const progressId = useId();
  const projectsId = useId();
  const { period, isPeriodEmpty, hasDuplicatePeriodFields } = document ?? {};
  const isInvalidPeriod = Boolean(document && (hasDuplicatePeriodFields || (!period && !isPeriodEmpty)));
  const stats = document && !isInvalidPeriod && calculateTaskStatistics(document.groups, period);
  const periodLabel = document && !isInvalidPeriod ? (period ? periodText(period) : allTasks) : undefined;
  const message = document ? (isInvalidPeriod ? invalidPeriod : empty) : unavailable;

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
          <h3 id={projectsId}>{projectsLabel}</h3>
          <p className="pfa-stats-caption">{taken}</p>
          <ul>{stats.projects.map(renderBar)}</ul>
        </section>
      </div>
    );
  }

  return (
    <section className="pfa-statistics" aria-labelledby={headingId}>
      <header className="pfa-stats-header">
        <div className="pfa-stats-title">
          <button type={BUTTON_TYPE} className="pfa-tool-button" aria-label={back} aria-controls={listId} onClick={onBack}>
            <Icon name={STATISTICS_ICONS.back} />
          </button>
          <h2 ref={headingRef} id={headingId} tabIndex={OMIT_FROM_TAB_ORDER}>{heading}</h2>
        </div>
        {periodLabel && <p className="pfa-stats-period">{periodLabel}</p>}
      </header>
      {renderCharts()}
    </section>
  );
}
