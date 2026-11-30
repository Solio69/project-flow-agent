import type { LinkedTask, LinkedTaskGroup } from "../linked-tasks";
import { isTodayGroup } from "../task-group";
import type { TaskPeriod } from "../types";
import { UNKNOWN_PROJECT } from "./constants";

type ProjectCount = {
  key: string | null;
  title: string;
  path?: string;
  emoji?: string;
  total: number;
  completed: number;
};

export type StatisticsProject = ProjectCount & { progress: number };
type TaskEntry = { task: LinkedTask; projectKey: string | null; linkedProject: string | null };

function chooseProject(current?: string | null, candidate?: string | null) {
  if (!current || !candidate) return current ?? candidate ?? null;
  return current < candidate ? current : candidate;
}

export function calculateTaskStatistics(groups: LinkedTaskGroup[], period?: TaskPeriod) {
  const projects = new Map<string | null, ProjectCount>();
  for (const group of groups) {
    if (isTodayGroup(group)) continue;
    const { title, link, line, notePath, projectEmoji } = group;
    const path = notePath ?? link;
    const key = path ?? String(line);
    if (!projects.has(key)) projects.set(key, { key, title, path, emoji: projectEmoji, total: 0, completed: 0 });
  }
  const { key: unknownKey, title: unknownTitle } = UNKNOWN_PROJECT;
  const unknownProject = { key: unknownKey, title: unknownTitle, total: 0, completed: 0 };
  projects.set(unknownKey, unknownProject);

  const entries = new Map<string | number, TaskEntry>();
  for (const group of groups) {
    const { tasks, notePath, link, line } = group;
    const isToday = isTodayGroup(group);
    const groupKey = notePath ?? link ?? String(line);
    for (const task of tasks) {
      const { completed: isCompleted, notePath: taskPath, projectPath } = task;
      const key = taskPath ?? task.line;
      const projectKey = isToday ? unknownKey : groupKey;
      const linkedProject = projectPath && projects.has(projectPath) ? projectPath : undefined;
      const previous = entries.get(key);
      const isPreferredCompletion = previous && isCompleted && !previous.task.completed;
      const selectedTask = isPreferredCompletion ? task : previous?.task ?? task;
      entries.set(key, {
        task: selectedTask,
        projectKey: chooseProject(previous?.projectKey, projectKey),
        linkedProject: chooseProject(previous?.linkedProject, linkedProject),
      });
    }
  }

  let total = 0;
  let completed = 0;
  for (const { task: { completed: isCompleted, completedAt }, projectKey, linkedProject } of entries.values()) {
    const isInPeriod = !period || (completedAt !== undefined && completedAt >= period.start && completedAt <= period.end);
    if (isCompleted && !isInPeriod) continue;
    const project = projects.get(linkedProject ?? projectKey) ?? unknownProject;
    project.total++;
    total++;
    if (isCompleted) {
      project.completed++;
      completed++;
    }
  }

  const progress = Array.from(projects.values())
    .filter(({ total }) => total > 0)
    .map((project) => ({ ...project, progress: project.completed / project.total }))
    .sort((first, second) => second.progress - first.progress);
  return { projects: progress, total, completed, remaining: total - completed };
}
