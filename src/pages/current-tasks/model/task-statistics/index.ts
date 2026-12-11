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

export function calculateTaskStatistics(groups: LinkedTaskGroup[], period?: TaskPeriod, historical: LinkedTaskGroup[] = []) {
  const projects = new Map<string | null, ProjectCount>();
  const grouped = [...groups, ...historical].map((group, index) => {
    const { title, link, notePath, projectEmoji } = group;
    const path = notePath ?? link;
    const key = path ?? (index < groups.length ? String(group.line) : `history:${title}`);
    const projectKey = isTodayGroup(group) ? null : key;
    if (projectKey !== null && !projects.has(key))
      projects.set(key, { key, title, path, emoji: projectEmoji, total: 0, completed: 0 });
    return { group, projectKey, index };
  });
  const { key: unknownKey, title: unknownTitle } = UNKNOWN_PROJECT;
  const unknownProject = { key: unknownKey, title: unknownTitle, total: 0, completed: 0 };
  projects.set(unknownKey, unknownProject);

  const idByPath = new Map<string, string | null>();
  for (const { group: { tasks } } of grouped) {
    for (const { id, notePath } of tasks) {
      if (!id || !notePath) continue;
      const known = idByPath.get(notePath);
      idByPath.set(notePath, known === undefined || known === id ? id : null);
    }
  }
  const entries = new Map<string, TaskEntry>();
  for (const { group: { tasks }, projectKey, index } of grouped) {
    for (const task of tasks) {
      const { completed: isCompleted, completedAt, id, notePath: taskPath, projectPath, isCompletionRecorded } = task;
      const stableId = id ?? (taskPath ? idByPath.get(taskPath) : undefined);
      const key = stableId ? `id:${stableId}` : taskPath ? `path:${taskPath}` : `row:${index}:${task.line}`;
      const linkedProject = projectPath && projects.has(projectPath) ? projectPath : undefined;
      const previous = entries.get(key);
      const isPreferredCompletion = previous && isCompleted && (!previous.task.completed ||
        (isCompletionRecorded && !previous.task.isCompletionRecorded) || (!previous.task.completedAt && completedAt));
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
