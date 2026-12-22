import type { App } from "obsidian";
import { resolveLink } from "../../../shared/api/obsidian";
import { TASKS_FORMAT } from "../model/current-tasks.constants";
import type { LinkedTask, LinkedTaskGroup, TasksSnapshot } from "../model/linked-tasks";
import { parseCurrentTasks } from "../model/parse-current-tasks";
import { projectFolder } from "../model/project-folder";
import { isTodayGroup } from "../model/task-group";
import type { CurrentTask } from "../model/types";
import { DIAGNOSTIC_COPY } from "./constants";
import { emojiForProject, readProjectEmojis } from "./project-emojis";
import { findSource } from "./source-note";
import { readCachedTaskProperties } from "./task-note-id";
import { HISTORY_COPY } from "../model/task-history";
import { readHistoryGroups } from "./read-task-history";
import { matchesCompletedTaskId } from "./completed-folder";

const { missingProjectNote, missingTaskNote, invalidTaskId, unknownTaskProject } = DIAGNOSTIC_COPY;
type ReadTasksOptions = {
  includesHistory?: boolean;
  readProperties?: typeof readCachedTaskProperties;
  onMissingHistoryLink?: (link: string) => void;
};

export async function readCurrentTasks(
  app: App,
  onRelatedPath: (path: string) => void,
  { includesHistory = true, readProperties = readCachedTaskProperties, onMissingHistoryLink }: ReadTasksOptions = {},
): Promise<TasksSnapshot | undefined> {
  const { vault } = app;
  const source = findSource(app);
  if (!source) return;

  const { path: sourcePath } = source;
  const sourceMarkdown = await vault.cachedRead(source);
  const document = parseCurrentTasks(sourceMarkdown);
  const { format, groups: parsedGroups, diagnostics } = document;
  const projectEmojis = await readProjectEmojis(vault);

  const projects = new Map<string, { title: string; path: string; emoji?: string }>();
  const linkedGroups: LinkedTaskGroup[] = parsedGroups.map((group) => {
    const { link, title, line } = group;
    if (!link) return group;
    const { file } = resolveLink(app, sourcePath, link);
    if (file) {
      const { path } = file;
      onRelatedPath(path);
      const emoji = emojiForProject(projectEmojis, path);
      projects.set(projectFolder(path, sourcePath) ?? title, { title, path, emoji });
      return { ...group, notePath: path, projectEmoji: emoji };
    }
    diagnostics.push({ line, message: missingProjectNote(title) });
    projects.set(title, { title, path: link });
    return group;
  });

  async function linkTask(
    task: CurrentTask,
    isToday: boolean,
  ): Promise<LinkedTask> {
    const { link, line, completed: isCompleted } = task;
    if (!link) return task;
    const { file } = resolveLink(app, sourcePath, link);
    if (!file) {
      diagnostics.push({ line, message: missingTaskNote(link) });
      return task;
    }
    const { path } = file;
    onRelatedPath(path);
    const linked: LinkedTask = { ...task, notePath: path };
    const isCurrentFormat = format === TASKS_FORMAT.properties;
    if (isCurrentFormat || isCompleted) {
      const properties = await readProperties(vault, file);
      if (!matchesCompletedTaskId(link, properties?.id) || !matchesCompletedTaskId(path, properties?.id)) {
        diagnostics.push({ line, message: invalidTaskId });
        return task;
      }
      if (properties?.completedAt) linked.completedAt = properties.completedAt;
      linked.id = properties?.id;
      if (isCurrentFormat) {
        if (!linked.id) diagnostics.push({ line, message: invalidTaskId });
      }
    }
    if (isToday) {
      const folder = projectFolder(path, sourcePath);
      const project = folder && projects.get(folder);
      if (project) {
        const { title, path: projectPath, emoji } = project;
        linked.projectPath = projectPath;
        if (isCurrentFormat) {
          linked.project = title;
          linked.projectEmoji = emoji;
        }
      } else if (isCurrentFormat) {
        diagnostics.push({ line, message: unknownTaskProject });
      }
    }
    return linked;
  }

  async function linkGroupTasks(group: LinkedTaskGroup) {
    const { tasks } = group;
    const isToday = isTodayGroup(group);
    return {
      ...group,
      tasks: await Promise.all(tasks.map((task) => linkTask(task, isToday))),
    };
  }

  const groups = await Promise.all(linkedGroups.map(linkGroupTasks));
  diagnostics.sort((first, second) => (first.line ?? 0) - (second.line ?? 0));
  const snapshot = { ...document, sourcePath, sourceMarkdown, groups };
  if (!includesHistory) return snapshot;
  try {
    return { ...snapshot, historyGroups: await readHistoryGroups(app, sourcePath, groups, onRelatedPath, onMissingHistoryLink, projectEmojis) };
  } catch (error) {
    console.error(HISTORY_COPY.readLog, error);
    return { ...snapshot, isHistoryUnavailable: true };
  }
}
