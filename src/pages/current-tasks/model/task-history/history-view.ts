import type { LinkedHistoryGroup, LinkedTask } from "../linked-tasks";
import type { TaskPeriod } from "../types";
import { MONTH_LENGTH } from "./constants";

export type HistoryViewTask = { task: LinkedTask; project: string; emoji?: string };
type HistoryDay = { date: string; tasks: HistoryViewTask[] };
type HistoryMonth = { month: string; days: HistoryDay[]; withoutDay: HistoryViewTask[]; taskCount: number };

export function groupHistoryForView(groups: readonly LinkedHistoryGroup[], period?: TaskPeriod) {
  const dated = new Map<string, HistoryViewTask[]>();
  const months = new Map<string, HistoryMonth>();
  const undated: HistoryViewTask[] = [];

  function monthGroup(month: string) {
    const existing = months.get(month);
    if (existing) return existing;
    const group: HistoryMonth = { month, days: [], withoutDay: [], taskCount: 0 };
    months.set(month, group);
    return group;
  }

  for (const { tasks, title, projectEmoji: emoji, historyMonth, historyDay, historyProject } of groups) {
    for (const task of tasks) {
      const { completedAt } = task;
      if (period && (!completedAt || completedAt < period.start || completedAt > period.end)) continue;
      const date = completedAt ?? historyDay;
      const project = completedAt ? title : historyProject ?? title;
      const entry = { task, project, emoji };
      if (date) {
        const day = dated.get(date) ?? [];
        day.push(entry);
        dated.set(date, day);
      } else if (historyMonth) {
        const month = monthGroup(historyMonth);
        month.withoutDay.push(entry);
        month.taskCount++;
      } else undated.push(entry);
    }
  }

  const days = [...dated].sort(([first], [second]) => second.localeCompare(first)).map(([date, tasks]) => ({ date, tasks }));
  if (!period) {
    for (const day of days) {
      const month = day.date.slice(0, MONTH_LENGTH);
      const group = monthGroup(month);
      group.days.push(day);
      group.taskCount += day.tasks.length;
    }
  }
  return { days, months: [...months.values()].sort((first, second) => second.month.localeCompare(first.month)), undated };
}
