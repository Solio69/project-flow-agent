import { EMPTY_STRING } from "../../../../shared/lib";
import { assertTaskLinkPath } from "../task-edit";
import { HISTORY_LINE_BREAK, HISTORY_NEW_TASK_PREFIX, HISTORY_NO_DATE, MONTH_LENGTH } from "./constants";
import { parseHistoryDocument, type HistoryDocument } from "./parse-document";

type Section = { month: string; project: string; row: string };
type Append = { offset: number; prefix: string };
type InsertionCache = { document?: HistoryDocument; anchors: Map<string, number> };
export type HistoryInsertion = { markdown: string; section: string; offset: number; length: number; anchor?: number; document?: HistoryDocument };

function taskSection(projectPath: string, taskPath: string, date?: string): Section {
  assertTaskLinkPath(projectPath);
  assertTaskLinkPath(taskPath);
  const month = date?.slice(0, MONTH_LENGTH) ?? HISTORY_NO_DATE;
  return { month: `## ${month}`, project: `### [[${projectPath}]]`, row: `${HISTORY_NEW_TASK_PREFIX}[[${taskPath}]]` };
}

function locateAppend(markdown: string, { month, project }: Section, eol: string, { headings }: HistoryDocument): Append {
  const parts = markdown.split(HISTORY_LINE_BREAK);
  const lineCount = (parts.length + 1) / 2;
  const monthIndex = headings.find(({ text }) => text === month)?.index ?? -1;
  if (monthIndex === -1) {
    const gap = markdown ? `${parts[parts.length - 1] ? eol : EMPTY_STRING}${eol}` : EMPTY_STRING;
    return { offset: markdown.length, prefix: `${gap}${month}${eol}${eol}${project}${eol}` };
  }

  const end = (from: number, level: number) => headings.find(({ index, depth }) => index > from && depth <= level)?.index ?? lineCount;
  const monthEnd = end(monthIndex, 2);
  const projectIndex = headings.find(({ text, index }) => index > monthIndex && index < monthEnd && text === project)?.index ?? -1;
  let insertion = projectIndex === -1 ? monthEnd : end(projectIndex, 3);
  while (parts[(insertion - 1) * 2] === EMPTY_STRING) insertion--;
  const before = parts.slice(0, insertion * 2).join(EMPTY_STRING);
  const separator = insertion === lineCount ? eol : EMPTY_STRING;
  const prefix = projectIndex === -1 ? `${separator}${eol}${project}${eol}` : separator;
  return { offset: before.length, prefix };
}

function insert(markdown: string, { offset }: Append, addition: string) {
  return `${markdown.slice(0, offset)}${addition}${markdown.slice(offset)}`;
}

export function appendHistoryTask(markdown: string, projectPath: string, taskPath: string, date?: string) {
  const section = taskSection(projectPath, taskPath, date);
  const eol = HISTORY_LINE_BREAK.exec(markdown)?.[0] ?? "\n";
  const append = locateAppend(markdown, section, eol, parseHistoryDocument(markdown));
  return insert(markdown, append, `${append.prefix}${section.row}${eol}`);
}

export function prepareHistoryTask(
  markdown: string, projectPath: string, taskPath: string, date: string | undefined, cache: InsertionCache,
): HistoryInsertion | undefined {
  const section = taskSection(projectPath, taskPath, date);
  const eol = HISTORY_LINE_BREAK.exec(markdown)?.[0] ?? "\n";
  const key = `${section.month}\n${section.project}`;
  const anchor = cache.anchors.get(key);
  const append = anchor === undefined
    ? locateAppend(markdown, section, eol, cache.document ?? parseHistoryDocument(markdown))
    : { offset: anchor, prefix: EMPTY_STRING };
  const fragment = `${append.prefix}${section.row}${eol}`;
  const next = insert(markdown, append, fragment);
  //TODO: После подтверждённого однострочного пункта AST соседей сохраняется. Определения ссылок запрещают этот путь.
  const isFullParse = anchor === undefined;
  const parsed = parseHistoryDocument(isFullParse ? next : fragment);
  const referenceOffset = append.prefix.length + HISTORY_NEW_TASK_PREFIX.length + (isFullParse ? append.offset : 0);
  const hasVisibleLink = parsed.rows.some(({ reference }) => reference?.offset === referenceOffset && reference.link === taskPath);
  if (!hasVisibleLink) return;
  const length = fragment.length;
  const parsedAnchor = parsed.singleLineRootItems.get(referenceOffset);
  const canCacheAnchor = !parsed.hasDefinitions && parsedAnchor === (isFullParse ? append.offset + length : length);
  return {
    markdown: next, section: key, offset: append.offset, length,
    document: isFullParse ? parsed : undefined,
    anchor: canCacheAnchor ? append.offset + length : undefined,
  };
}
