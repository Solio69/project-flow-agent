import type { LinkedHistoryGroup, LinkedTask } from "../linked-tasks";
import type { TaskPeriod } from "../types";
import { MONTH_LENGTH } from "./constants";

export type HistoryViewTask = { task: LinkedTask; project: string; emoji?: string };
type HistoryDay = { date: string; tasks: HistoryViewTask[] };
type HistoryMonth = { month: string; days: HistoryDay[]; taskCount: number };
type UndatedTasks = { line: number; period?: string; labels: Map<string | undefined, HistoryViewTask[]> };

export function groupHistoryForView(groups: readonly LinkedHistoryGroup[], period?: TaskPeriod) {
  const dated = new Map<string, HistoryViewTask[]>();
  const undatedByPeriod = new Map<number, UndatedTasks>();
  for (const { tasks, title: project, projectEmoji: emoji, legacyPeriod, legacyDate, legacyProject } of groups) {
    for (const task of tasks) {
      const { completedAt } = task;
      if (completedAt) {
        if (period && (completedAt < period.start || completedAt > period.end)) continue;
        const day = dated.get(completedAt) ?? [];
        day.push({ task, project, emoji });
        dated.set(completedAt, day);
      } else if (!period) {
        const line = legacyPeriod?.line ?? 0;
        const group = undatedByPeriod.get(line) ?? { line, period: legacyPeriod?.label, labels: new Map() };
        const entries = group.labels.get(legacyDate) ?? [];
        entries.push({ task, project: legacyProject ?? project, emoji });
        group.labels.set(legacyDate, entries);
        undatedByPeriod.set(line, group);
      }
    }
  }

  const days = [...dated].sort(([first], [second]) => second.localeCompare(first)).map(([date, tasks]) => ({ date, tasks }));
  const months = new Map<string, HistoryMonth>();
  if (!period) {
    for (const day of days) {
      const month = day.date.slice(0, MONTH_LENGTH);
      const group = months.get(month) ?? { month, days: [], taskCount: 0 };
      group.days.push(day);
      group.taskCount += day.tasks.length;
      months.set(month, group);
    }
  }
  const undated = [...undatedByPeriod.values()].map(({ line, period, labels }) => ({ line, period, labels: [...labels] }));
  return { days, months: [...months.values()], undated };
}
