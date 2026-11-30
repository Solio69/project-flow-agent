import { ProjectIcon } from "../ProjectIcon";
import { PERCENT, STATISTICS_COPY } from "./constants";

const { count } = STATISTICS_COPY;

export function StatisticsValues({ title, amount, total, project: isProject = false, emoji }: {
  title: string;
  amount: number;
  total: number;
  project?: boolean;
  emoji?: string;
}) {
  return (
    <div className="pfa-stats-values">
      <span className="pfa-stats-name">
        {isProject ? <ProjectIcon emoji={emoji} /> : <span className="pfa-stats-dot" aria-hidden />}
        <span>{title}</span>
      </span>
      <span className="pfa-stats-count">{count(amount, total)}</span>
      <span className="pfa-stats-share">{PERCENT.format(amount / total)}</span>
    </div>
  );
}
