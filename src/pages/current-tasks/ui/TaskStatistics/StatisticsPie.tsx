import { projectAppearance } from "../project-appearance";
import type { StatisticsProject } from "../../model/task-statistics";
import { StatisticsValues } from "./StatisticsValues";
import { FULL_TURN, PERCENT, PIE_RADIUS, PIE_VIEW_BOX, STATISTICS_COPY } from "./constants";

const { denominator, remainder, result } = STATISTICS_COPY;

function piePoint(angle: number) {
  return `${PIE_RADIUS * Math.sin(angle)} ${-PIE_RADIUS * Math.cos(angle)}`;
}

export function StatisticsPie({ projects, total, completed, remaining }: {
  projects: StatisticsProject[];
  total: number;
  completed: number;
  remaining: number;
}) {
  const sectors = projects.filter(({ completed: count }) => count > 0).map(({ key, title, path, completed: amount }) => ({
    key: `project:${key}`, title, tone: projectAppearance(path)?.tone, amount, isRemainder: false,
  }));
  if (remaining > 0) {
    sectors.push({ key: "remaining", title: remainder, tone: undefined, amount: remaining, isRemainder: true });
  }

  function renderSlices() {
    let cumulative = 0;
    return sectors.map(({ key, tone, amount, isRemainder }) => {
      const from = piePoint(cumulative / total * FULL_TURN);
      cumulative += amount;
      const to = piePoint(cumulative / total * FULL_TURN);
      const largeArc = Number(amount > total / 2);
      const path = `M 0 0 L ${from} A ${PIE_RADIUS} ${PIE_RADIUS} 0 ${largeArc} 1 ${to} Z`;
      return amount === total
        ? <circle key={key} r={PIE_RADIUS} data-project-tone={tone} data-remaining={isRemainder} />
        : <path key={key} d={path} data-project-tone={tone} data-remaining={isRemainder} />;
    });
  }

  function renderLegend() {
    return sectors.map(({ key, title, tone, amount, isRemainder }) => (
      <li key={key} data-project-tone={tone} data-remaining={isRemainder}>
        <StatisticsValues title={title} amount={amount} total={total} />
      </li>
    ));
  }

  return (
    <>
      <p className="pfa-stats-summary">
        <strong>{result(completed, total)}</strong> · {PERCENT.format(completed / total)}
      </p>
      <div className="pfa-stats-pie-layout">
        <svg className="pfa-stats-pie" viewBox={PIE_VIEW_BOX} aria-hidden>{renderSlices()}</svg>
        <div className="pfa-stats-legend">
          <p className="pfa-stats-caption">{denominator(total)}</p>
          <ul>{renderLegend()}</ul>
        </div>
      </div>
    </>
  );
}
