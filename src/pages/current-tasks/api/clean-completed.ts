import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import type { App, TFile } from "obsidian";
import { isString } from "../../../shared/lib";
import { vaultParentPath } from "../../../shared/lib/note-path";
import { COMPLETED_FOLDER_SUFFIX } from "../model/task-completion";
import { HISTORY_COPY, parseTaskHistory, type HistoryFailure } from "../model/task-history";
import { CURRENT_TASK_ID_MARKERS } from "../model/task-history/constants";
import { TASK_LINKS_PATTERN, WIKI_LINK_ALIAS_SEPARATOR } from "../model/parse-current-tasks.constants";
import { isEditableList, TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { isCompletedTaskPath, isReusableCompletedPath, matchesCompletedTaskId } from "./completed-folder";
import { historyTaskId } from "./history-task-identity";
import { readCurrentTasks } from "./read-current-tasks";
import { resolveHistoryFile, taskHistoryPath } from "./read-task-history";
import { assertCurrentSource, findSource } from "./source-note";
import { readCompletionProperties } from "./task-completion-properties";
import { isLinkToTaskPath, matchesTaskFile } from "./task-file-move-links";
import { readTaskId, verifyTaskNote } from "./task-note-id";
import { trashSystem } from "./trash-system";

const { historyChanged, cleanFailed } = HISTORY_COPY;
const { conflict, taskChanged } = TASK_EDIT_COPY;

function markdownLinks(node: Nodes): string[] {
  if (node.type === "link" || node.type === "definition") {
    try {
      return [decodeURIComponent(node.url)];
    } catch {
      return [node.url];
    }
  }
  return "children" in node ? node.children.flatMap(markdownLinks) : [];
}

function resolveExactHistoryFile(app: App, historyPath: string, link: string | undefined) {
  if (!link) return;
  const file = resolveHistoryFile(app, historyPath, link);
  if (file && isLinkToTaskPath(link, file.path)) return file;
}

export async function cleanCompleted(app: App) {
  const { vault } = app;
  const failures: HistoryFailure[] = [];
  let moved = 0;
  const source = findSource(app);
  if (!source) throw new TaskEditError(conflict);
  const { path: sourcePath } = source;
  const historyPath = taskHistoryPath(sourcePath);
  const history = vault.getFileByPath(historyPath);
  const markdown = history ? await vault.read(history) : undefined;
  const snapshot = await readCurrentTasks(app, () => {}, { includesHistory: false });
  if (!snapshot || snapshot.sourcePath !== sourcePath || !isEditableList(snapshot)) throw new TaskEditError(conflict);
  assertCurrentSource(app, source, sourcePath);
  if (vault.getFileByPath(historyPath) !== history) throw new TaskEditError(historyChanged);
  if (!history || markdown === undefined) return { moved, failures };
  if (await vault.read(history) !== markdown) throw new TaskEditError(historyChanged);
  const { sourceMarkdown, groups } = snapshot;
  const currentTasks = groups.flatMap(({ tasks }) => tasks);
  const currentMarkerIds = new Set(Array.from(sourceMarkdown.matchAll(CURRENT_TASK_ID_MARKERS), ([, id]) => id));
  const wikiLinks = Array.from(sourceMarkdown.matchAll(TASK_LINKS_PATTERN), ([, contents]) =>
    contents.split(WIKI_LINK_ALIAS_SEPARATOR, 1)[0].trim());
  const currentLinks = [...new Set([...wikiLinks, ...markdownLinks(fromMarkdown(sourceMarkdown))])];
  const isReferencedInCurrent = (file: TFile, path: string, id: string) =>
    currentMarkerIds.has(id) || currentTasks.some((task) => task.id === id || task.notePath === path) ||
    currentLinks.some((link) => isLinkToTaskPath(link, path) || matchesTaskFile(app, sourcePath, link, file));
  const rows = parseTaskHistory(markdown);
  const countsById = new Map<string, number>();
  const countsByFile = new Map<TFile, number>();
  const filesWithInvalidMarkers = new Set<TFile>();
  const unmarkedFilesById = new Map<string, Set<TFile>>();
  const legacyNotes = new Map<string, { file: TFile; path: string; mtime: number; size: number; id?: string }>();
  for (const row of rows) {
    const { reference, taskId } = row;
    if (!reference) continue;
    const { link } = reference;
    const linked = resolveHistoryFile(app, historyPath, link);
    const recordedId = historyTaskId(row);
    const ids = new Set<string>();
    if (recordedId) ids.add(recordedId);
    if (taskId) ids.add(taskId);
    const isReusable = linked && isReusableCompletedPath(linked.path);
    if (linked && isReusable && recordedId === null) filesWithInvalidMarkers.add(linked);
    if (linked && (!recordedId || (!isReusable && !isCompletedTaskPath(link)))) {
      let verified = legacyNotes.get(link);
      if (!verified) {
        const { path, stat: { mtime, size } } = linked;
        verified = { file: linked, path, mtime, size, id: await readTaskId(vault, linked) };
        legacyNotes.set(link, verified);
      }
      if (verified.id && isReusable) {
        const files = unmarkedFilesById.get(verified.id) ?? new Set<TFile>();
        files.add(linked);
        unmarkedFilesById.set(verified.id, files);
      } else if (verified.id) ids.add(verified.id);
    }
    for (const id of ids) countsById.set(id, (countsById.get(id) ?? 0) + 1);
    if (linked && !isReusable) countsByFile.set(linked, (countsByFile.get(linked) ?? 0) + 1);
  }

  for (const row of rows) {
    const { title, reference, projectReference, recordedCompletionDate, taskId } = row;
    if (!recordedCompletionDate || !reference || (taskId === undefined && !reference.hasExplicitTitle)) continue;
    const { link } = reference;
    const id = historyTaskId(row);
    if (!id || countsById.get(id) !== 1) continue;
    const file = resolveExactHistoryFile(app, historyPath, link);
    const project = resolveExactHistoryFile(app, historyPath, projectReference?.link);
    if (!file || !project || filesWithInvalidMarkers.has(file)) continue;
    const { path } = file;
    const isReusable = isReusableCompletedPath(path);
    if (!isReusable && countsByFile.get(file) !== 1) continue;
    const unmarked = unmarkedFilesById.get(id);
    const hasUnmarkedDuplicate = unmarked && unmarked.size > (isReusable && unmarked.has(file) ? 1 : 0);
    if (hasUnmarkedDuplicate) continue;
    if (!isCompletedTaskPath(path) || !matchesCompletedTaskId(path, id)) continue;
    const { path: projectPath } = project;
    const folder = vaultParentPath(projectPath);
    if (!folder) continue;
    const archive = `${folder}${COMPLETED_FOLDER_SUFFIX}`;
    if (vaultParentPath(path) !== archive || isReferencedInCurrent(file, path, id)) continue;

    try {
      const { file: verified, markdown: taskMarkdown, assertUnchanged } = await verifyTaskNote(vault, path, id, taskChanged);
      if (verified !== file) throw new TaskEditError(taskChanged);
      const properties = await readCompletionProperties(app, file);
      if (properties.date !== recordedCompletionDate || (taskId === undefined && !isString(properties.title))) continue;
      const { stat: { mtime: sourceMtime, size: sourceSize } } = source;
      const { stat: { mtime: historyMtime, size: historySize } } = history;
      const verifyRecords = async () => {
        const [current, savedHistory] = await Promise.all([vault.read(source), vault.read(history)]);
        if (current !== sourceMarkdown) throw new TaskEditError(conflict);
        if (savedHistory !== markdown) throw new TaskEditError(historyChanged);
        const assertRecords = () => {
          assertCurrentSource(app, source, sourcePath);
          if (source.stat.mtime !== sourceMtime || source.stat.size !== sourceSize) throw new TaskEditError(conflict);
          if (vault.getFileByPath(historyPath) !== history || vault.getFileByPath(projectPath) !== project ||
              history.stat.mtime !== historyMtime || history.stat.size !== historySize)
            throw new TaskEditError(historyChanged);
          for (const [link, { file: legacyFile, path, mtime, size }] of legacyNotes) {
            if (isReusable && legacyFile === file) continue;
            if (resolveHistoryFile(app, historyPath, link) !== legacyFile || legacyFile.path !== path ||
                legacyFile.stat.mtime !== mtime || legacyFile.stat.size !== size) throw new TaskEditError(historyChanged);
          }
        };
        assertRecords();
        return assertRecords;
      };
      await verifyRecords();
      await trashSystem(vault, path, taskMarkdown, () => {
        assertUnchanged();
        if (isReferencedInCurrent(file, path, id)) throw new TaskEditError(conflict);
      }, verifyRecords);
      moved++;
      await verifyRecords();
    } catch (error) {
      if (error instanceof TaskEditError && error.message === taskChanged) continue;
      failures.push({ title, message: error instanceof TaskEditError ? error.message : cleanFailed });
      break;
    }
  }
  return { moved, failures };
}
