import type { App } from "obsidian";
import { resolveLink } from "../../../shared/api/obsidian";
import { noteName } from "../../../shared/lib/note-path";
import { completedTaskIdFromPath, isCompletedTaskPath } from "../model/task-completion";
import { TASKS_FORMAT } from "../model/current-tasks.constants";
import type { LinkedTask, LinkedTaskGroup, TasksSnapshot } from "../model/linked-tasks";
import { parseCurrentTasks } from "../model/parse-current-tasks";
import { projectFolder } from "../model/project-folder";
import { isTodayGroup } from "../model/task-group";
import type { CurrentTask } from "../model/types";
import { DIAGNOSTIC_COPY } from "./constants";
import { emojiForProject, readProjectEmojis } from "./project-emojis";
import { findSource } from "./source-note";
import { tryReadTaskProperties } from "./task-note-id";
import { HISTORY_COPY } from "../model/task-history";
import { historyTransferStatus } from "../model/task-history/transfer-status";
import { HISTORY_TRANSFER_STATUS } from "../model/task-history/constants";
import { readHistoryGroups } from "./read-task-history";
import { matchesCompletedTaskId } from "./completed-folder";

const { missingProjectNote, missingTaskNote, invalidTaskId, unknownTaskProject } = DIAGNOSTIC_COPY;
type ReadTasksOptions = {
  includesHistory?: boolean;
  readProperties?: typeof tryReadTaskProperties;
  onMissingLink?: (link: string) => void;
};

export async function readCurrentTasks(
  app: App,
  onRelatedPath: (path: string) => void,
  { includesHistory = true, readProperties = tryReadTaskProperties, onMissingLink }: ReadTasksOptions = {},
): Promise<TasksSnapshot | undefined> {
  const { vault } = app;
  const source = findSource(app);
  if (!source) return;

  const { path: sourcePath } = source;
  const sourceMarkdown = await vault.read(source);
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
    onMissingLink?.(link);
    diagnostics.push({ line, message: missingProjectNote(title) });
    projects.set(title, { title, path: link });
    return group;
  });

  async function linkTask(
    task: CurrentTask,
    isToday: boolean,
  ): Promise<LinkedTask> {
    const { link, line, completed: isCompleted, completionId } = task;
    if (!link) return task;
    const { file } = resolveLink(app, sourcePath, link);
    if (!file) {
      onMissingLink?.(link);
      diagnostics.push({ line, message: missingTaskNote(link) });
      return task;
    }
    const { path } = file;
    onRelatedPath(path);
    const title = noteName(path);
    const linked: LinkedTask = { ...task, title, notePath: path };
    const isCurrentFormat = format === TASKS_FORMAT.properties;
    if (isCurrentFormat || isCompleted) {
      const properties = await readProperties(vault, file);
      const id = properties?.id;
      const isMarkerInvalid = completionId !== undefined && (!isCompleted || !completionId || completionId !== id);
      const needsMarker = isCompleted && id && isCompletedTaskPath(path) && !completedTaskIdFromPath(path);
      const isMarkerMissing = needsMarker && !completionId;
      if (isMarkerInvalid || isMarkerMissing || !matchesCompletedTaskId(link, id) || !matchesCompletedTaskId(path, id)) {
        diagnostics.push({ line, message: invalidTaskId });
        return { ...task, title };
      }
      if (properties?.completedAt) linked.completedAt = properties.completedAt;
      if (properties?.isRecurring) linked.isRecurring = true;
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
    const historyGroups = await readHistoryGroups(app, sourcePath, groups, onRelatedPath, onMissingLink, projectEmojis);
    const statusOf = historyTransferStatus(groups, historyGroups);
    for (const group of groups) {
      for (const task of group.tasks) {
        if (statusOf(task, group) === HISTORY_TRANSFER_STATUS.pending) task.isHistoryTransferPending = true;
      }
    }
    return { ...snapshot, historyGroups };
  } catch (error) {
    console.error(HISTORY_COPY.readLog, error);
    return { ...snapshot, isHistoryUnavailable: true };
  }
}
