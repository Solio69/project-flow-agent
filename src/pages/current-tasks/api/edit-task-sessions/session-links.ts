import type { App, TFile } from "obsidian";
import { resolveLink } from "../../../../shared/api/obsidian";
import { insertTasksAfterTask, prependProjectTasks } from "../../model/task-create";
import { findTaskGroup, readEditableList, TaskEditError, type TaskRow } from "../../model/task-edit";
import { isTodayGroup } from "../../model/task-group";
import type { EditTaskSessionsReceipt } from "../../model/task-rename";
import { EDIT_SESSIONS_COPY } from "../../model/task-rename/edit-sessions.constants";
import { isLinkToTaskPath } from "../task-file-move-links";

const { changed } = EDIT_SESSIONS_COPY;

export function insertRemainingSessions(
  markdown: string, original: TaskRow, projectLink: string | undefined, plan: EditTaskSessionsReceipt, linkedCount: number,
) {
  const { groups } = readEditableList(markdown);
  const group = plan.isToday ? groups.find((group) => group.link === projectLink) : findTaskGroup(groups, original);
  if (!group || isTodayGroup(group)) throw new TaskEditError(changed);
  const { tasks } = group;
  const start = plan.isToday ? 0 : tasks.findIndex(({ line }) => line === original.line) + 1;
  const prefix = tasks.slice(start, start + linkedCount);
  const isPrefix = prefix.length === linkedCount && prefix.every(({ link }, index) =>
    link && isLinkToTaskPath(link, plan.notes[index].path));
  if (!isPrefix) throw new TaskEditError(changed);
  const paths = plan.notes.slice(linkedCount).map(({ path }) => path);
  if (!paths.length) return markdown;
  const previous = prefix[prefix.length - 1];
  if (previous?.link) return insertTasksAfterTask(markdown, { line: previous.line, link: previous.link }, paths);
  return plan.isToday ? prependProjectTasks(markdown, group.line, paths) : insertTasksAfterTask(markdown, original, paths);
}

export function confirmOriginalRow(app: App, markdown: string, file: TFile, plan: EditTaskSessionsReceipt) {
  const { groups } = readEditableList(markdown);
  const { sourcePath, taskPath, isToday, groupLink } = plan;
  const matches = groups.flatMap((group) => group.tasks
    .filter(({ link }) => link && (isLinkToTaskPath(link, taskPath) || resolveLink(app, sourcePath, link).file === file))
    .map((task) => ({ group, task })));
  const [selected, duplicate] = matches;
  if (!selected || duplicate || isTodayGroup(selected.group) !== isToday || selected.group.link !== groupLink)
    throw new TaskEditError(changed);
  const { line, link, completed: isCompleted } = selected.task;
  if (!link || isCompleted || !isLinkToTaskPath(link, taskPath) || resolveLink(app, sourcePath, link).file !== file)
    throw new TaskEditError(changed);
  return { line, link };
}
