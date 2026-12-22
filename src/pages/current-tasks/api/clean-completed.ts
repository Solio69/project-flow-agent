import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import type { App, TFile } from "obsidian";
import { isString } from "../../../shared/lib";
import { vaultParentPath } from "../../../shared/lib/note-path";
import { COMPLETED_FOLDER_SUFFIX } from "../model/task-completion";
import { HISTORY_COPY, parseTaskHistory, type HistoryFailure } from "../model/task-history";
import { TASK_LINKS_PATTERN, WIKI_LINK_ALIAS_SEPARATOR } from "../model/parse-current-tasks.constants";
import { isEditableList, TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { completedTaskIdAt } from "./completed-folder";
import { readCurrentTasks } from "./read-current-tasks";
import { resolveHistoryFile, taskHistoryPath } from "./read-task-history";
import { assertCurrentSource, requireSource } from "./source-note";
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
  const snapshot = await readCurrentTasks(app, () => {}, { includesHistory: false });
  if (!snapshot || !isEditableList(snapshot)) throw new TaskEditError(conflict);
  const { sourcePath, sourceMarkdown, groups } = snapshot;
  const source = requireSource(app, sourcePath);
  const historyPath = taskHistoryPath(sourcePath);
  const history = vault.getFileByPath(historyPath);
  if (!history) return { moved, failures };
  const markdown = await vault.read(history);
  const currentTasks = groups.flatMap(({ tasks }) => tasks);
  const wikiLinks = Array.from(sourceMarkdown.matchAll(TASK_LINKS_PATTERN), ([, contents]) =>
    contents.split(WIKI_LINK_ALIAS_SEPARATOR, 1)[0].trim());
  const currentLinks = [...new Set([...wikiLinks, ...markdownLinks(fromMarkdown(sourceMarkdown))])];
  const isReferencedInCurrent = (file: TFile, path: string, id: string) =>
    currentTasks.some((task) => task.id === id || task.notePath === path) ||
    currentLinks.some((link) => isLinkToTaskPath(link, path) || matchesTaskFile(app, sourcePath, link, file));
  const rows = parseTaskHistory(markdown);
  const countsById = new Map<string, number>();
  const countsByFile = new Map<TFile, number>();
  const legacyNotes = new Map<string, { file: TFile; path: string; mtime: number; size: number; id?: string }>();
  for (const { reference } of rows) {
    if (!reference) continue;
    const { link } = reference;
    const linked = resolveHistoryFile(app, historyPath, link);
    let id = completedTaskIdAt(link);
    if (!id && linked) {
      let verified = legacyNotes.get(link);
      if (!verified) {
        const { path, stat: { mtime, size } } = linked;
        verified = { file: linked, path, mtime, size, id: await readTaskId(vault, linked) };
        legacyNotes.set(link, verified);
      }
      id = verified.id;
    }
    if (id) countsById.set(id, (countsById.get(id) ?? 0) + 1);
    if (linked) countsByFile.set(linked, (countsByFile.get(linked) ?? 0) + 1);
  }

  for (const { title, reference, projectReference, recordedCompletionDate } of rows) {
    if (!recordedCompletionDate || !reference?.hasExplicitTitle) continue;
    const { link } = reference;
    const id = completedTaskIdAt(link);
    if (!id || countsById.get(id) !== 1) continue;
    const file = resolveExactHistoryFile(app, historyPath, link);
    const project = resolveExactHistoryFile(app, historyPath, projectReference?.link);
    if (!file || !project || countsByFile.get(file) !== 1) continue;
    const { path } = file;
    const { path: projectPath } = project;
    const folder = vaultParentPath(projectPath);
    if (!folder) continue;
    const archive = `${folder}${COMPLETED_FOLDER_SUFFIX}`;
    if (vaultParentPath(path) !== archive || isReferencedInCurrent(file, path, id)) continue;

    try {
      const { file: verified, markdown: taskMarkdown, assertUnchanged } = await verifyTaskNote(vault, path, id, taskChanged);
      if (verified !== file) throw new TaskEditError(taskChanged);
      const properties = await readCompletionProperties(app, file);
      if (!isString(properties.title) || properties.date !== recordedCompletionDate) continue;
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
          for (const [link, { file, path, mtime, size }] of legacyNotes) {
            if (resolveHistoryFile(app, historyPath, link) !== file || file.path !== path ||
                file.stat.mtime !== mtime || file.stat.size !== size) throw new TaskEditError(historyChanged);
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
