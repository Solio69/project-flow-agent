import { parseLinktext, type App, type TFile } from "obsidian";
import { resolveLink } from "../../../shared/api/obsidian";
import { MARKDOWN_EXTENSION_PATTERN, noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../shared/lib/note-path";
import { TASK_GROUP_KIND } from "../model/current-tasks.constants";
import type { LinkedHistoryGroup, LinkedTask, LinkedTaskGroup } from "../model/linked-tasks";
import { EMPTY_STRING } from "../../../shared/lib";
import { projectFolder } from "../model/project-folder";
import { parseHistoryDocument, TASK_HISTORY_FILE } from "../model/task-history";
import { historyJournals, matchesHistoryJournal } from "../model/task-history/journal";
import { HISTORY_UNKNOWN_PROJECT } from "../model/task-history/constants";
import { isTodayGroup } from "../model/task-group";
import { tryReadTaskProperties, readTaskProperties } from "./task-note-id";
import { emojiForProject } from "./project-emojis";
import { isCompletedTaskPath, isReusableCompletedPath } from "./completed-folder";
import { hasCompatibleHistoryId, historyTaskId, legacyHistoryTaskId } from "./history-task-identity";
import { isLinkToTaskPath } from "./task-file-move-links";

export function taskHistoryPath(sourcePath: string) {
  const parent = vaultParentPath(sourcePath);
  return parent ? `${parent}${VAULT_PATH_SEPARATOR}${TASK_HISTORY_FILE}` : TASK_HISTORY_FILE;
}

export function resolveHistoryFile(app: App, sourcePath: string, link: string | undefined) {
  if (!link) return undefined;
  const { file: note } = resolveLink(app, sourcePath, link);
  return note && MARKDOWN_EXTENSION_PATTERN.test(note.path) && app.vault.getFileByPath(note.path) === note ? note : undefined;
}

export async function readHistoryGroups(
  app: App, sourcePath: string, groups: LinkedTaskGroup[], onRelatedPath: (path: string) => void,
  onMissingLink?: (link: string) => void, projectEmojis?: Record<string, unknown>, rawMarkdown?: string,
): Promise<LinkedHistoryGroup[]> {
  const historyPath = taskHistoryPath(sourcePath);
  onRelatedPath(historyPath);
  const history = app.vault.getFileByPath(historyPath);
  if (!history) return [];
  const markdown = rawMarkdown ?? await app.vault.read(history);
  const document = parseHistoryDocument(markdown);
  const { rows: parsed } = document;
  const referenceCounts = new Map<string, number>();
  for (const { reference } of parsed) {
    if (reference) referenceCounts.set(reference.raw, (referenceCounts.get(reference.raw) ?? 0) + 1);
  }
  const properties = new Map<TFile, ReturnType<typeof tryReadTaskProperties>>();
  function read(file: TFile) {
    const request = properties.get(file) ?? (rawMarkdown === undefined
      ? tryReadTaskProperties(app.vault, file) : readTaskProperties(app.vault, file));
    properties.set(file, request);
    return request;
  }
  const pendingLinks = new Map<string, TFile | null>();
  for (const { journal } of historyJournals(markdown, document)) {
    const file = app.vault.getFileByPath(journal.to);
    if (!file) continue;
    onRelatedPath(file.path);
    if (!matchesHistoryJournal(file, (await read(file))?.id, journal)) continue;
    const confirmedCounts = new Map<string, number>();
    for (const raw of journal.links) confirmedCounts.set(raw, (confirmedCounts.get(raw) ?? 0) + 1);
    for (const [raw, count] of confirmedCounts) {
      if ((referenceCounts.get(raw) ?? 0) > count) continue;
      const previous = pendingLinks.get(raw);
      pendingLinks.set(raw, previous === undefined || previous === file ? file : null);
    }
  }
  const projectGroups = groups.filter((group) => !isTodayGroup(group));
  const rows = await Promise.all(parsed.map(async (row) => {
    const { reference, project, projectReference, line, title, historyMonth, historyDay, recordedCompletionDate } = row;
    const candidate = resolveHistoryFile(app, historyPath, reference?.link) ??
      (reference ? pendingLinks.get(reference.raw) ?? undefined : undefined);
    const recordedId = historyTaskId(row);
    const expectedId = recordedId ?? (recordedId === undefined ? legacyHistoryTaskId(candidate?.path) : undefined);
    if (candidate) onRelatedPath(candidate.path);
    const taskProperties = candidate ? await read(candidate) : undefined;
    const { link: referenceLink } = reference ?? {};
    const isReusedHistoryPath = Boolean(referenceLink && isReusableCompletedPath(referenceLink) &&
      recordedId !== null && taskProperties?.id && recordedId !== taskProperties.id);
    const isExactPathRequired = row.taskId !== undefined || Boolean(referenceLink &&
      ((recordedId && referenceLink.includes(VAULT_PATH_SEPARATOR)) || isCompletedTaskPath(referenceLink)));
    const linked = candidate && reference &&
      (!isExactPathRequired || isLinkToTaskPath(reference.link, candidate.path)) &&
      hasCompatibleHistoryId(candidate.path, taskProperties?.id, recordedId) ? candidate : undefined;
    if (!linked && reference) onMissingLink?.(reference.link);
    const projectFile = resolveHistoryFile(app, historyPath, projectReference?.link);
    if (projectFile) onRelatedPath(projectFile.path);
    else if (projectReference) onMissingLink?.(projectReference.link);
    const folder = linked && projectFolder(linked.path, sourcePath);
    const matches = projectGroups.filter(({ notePath, title }) => {
      if (projectFile) return notePath === projectFile.path;
      if (folder && notePath && projectFolder(notePath, sourcePath) === folder) return true;
      return project === title && !folder;
    });
    const [current, ambiguous] = matches;
    const currentProject = ambiguous ? undefined : current;
    const notePath = currentProject?.notePath ?? projectFile?.path;
    const projectTitle = currentProject?.title ?? (projectFile && noteName(projectFile.path)) ?? project ?? folder;
    const { subpath } = reference ? parseLinktext(reference.link) : {};
    const task: LinkedTask = {
      line, title: linked ? noteName(linked.path) : title, completed: true,
      link: linked ? `${linked.path}${subpath ?? EMPTY_STRING}` : reference?.link, notePath: linked?.path, projectPath: notePath,
      id: expectedId ?? (linked ? taskProperties?.id : undefined),
      completedAt: recordedCompletionDate ?? (linked ? taskProperties?.completedAt : undefined),
      isCompletionRecorded: recordedCompletionDate !== undefined,
    };
    const iconPath = notePath ?? folder;
    const projectEmoji = currentProject?.projectEmoji ?? (iconPath ? emojiForProject(projectEmojis, iconPath) : undefined);
    return {
      kind: projectTitle ? TASK_GROUP_KIND.project : TASK_GROUP_KIND.today,
      line, title: projectTitle ?? HISTORY_UNKNOWN_PROJECT, notePath, link: currentProject?.link,
      projectEmoji, historyMonth, historyDay, historyProject: project, tasks: [task],
      historyProjectPath: projectReference ? projectFile?.path ?? null : undefined,
      historyReferenceLink: reference?.link,
      isReusedHistoryPath,
    };
  }));
  return rows;
}
