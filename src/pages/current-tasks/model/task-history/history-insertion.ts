import { EMPTY_STRING } from "../../../../shared/lib";
import { formatTaskLink } from "../task-edit";
import { HISTORY_LINE_BREAK, HISTORY_NEW_TASK_PREFIX, HISTORY_NO_DATE, MONTH_LENGTH } from "./constants";
import { parseHistoryDocument, type HistoryDocument, type HistoryRow } from "./parse-document";

type Section = { month: string; day?: string; project: string; row: string };
type Append = { offset: number; prefix: string };
type InsertionCache = { document?: HistoryDocument; anchors: Map<string, number> };
export type HistoryInsertion = { markdown: string; section: string; offset: number; length: number; anchor?: number; document?: HistoryDocument };

function taskSection(projectPath: string, row: string, date?: string): Section {
  const month = date?.slice(0, MONTH_LENGTH) ?? HISTORY_NO_DATE;
  return {
    month: `## ${month}`,
    day: date ? `### ${date}` : undefined,
    project: `${date ? "####" : "###"} ${formatTaskLink(projectPath)}`,
    row,
  };
}

function newTaskRow(taskPath: string, id?: string) {
  return `${HISTORY_NEW_TASK_PREFIX}${formatTaskLink(taskPath, id)}`;
}

function locateAppend(markdown: string, { month, day, project }: Section, eol: string, { headings }: HistoryDocument): Append {
  const parts = markdown.split(HISTORY_LINE_BREAK);
  const lineCount = (parts.length + 1) / 2;
  const monthIndex = headings.find(({ text }) => text === month)?.index ?? -1;
  if (monthIndex === -1) {
    const gap = markdown ? `${parts[parts.length - 1] ? eol : EMPTY_STRING}${eol}` : EMPTY_STRING;
    const dayHeading = day ? `${day}${eol}${eol}` : EMPTY_STRING;
    return { offset: markdown.length, prefix: `${gap}${month}${eol}${eol}${dayHeading}${project}${eol}` };
  }

  const end = (from: number, level: number) => headings.find(({ index, depth }) => index > from && depth <= level)?.index ?? lineCount;
  const monthEnd = end(monthIndex, 2);
  const dayIndex = day ? headings.find(({ text, index }) => index > monthIndex && index < monthEnd && text === day)?.index ?? -1 : monthIndex;
  const sectionEnd = day && dayIndex !== -1 ? end(dayIndex, 3) : monthEnd;
  const projectIndex = dayIndex === -1 ? -1 : headings.find(({ text, index }) => index > dayIndex && index < sectionEnd && text === project)?.index ?? -1;
  let insertion = projectIndex === -1 ? sectionEnd : end(projectIndex, day ? 4 : 3);
  while (parts[(insertion - 1) * 2] === EMPTY_STRING) insertion--;
  const before = parts.slice(0, insertion * 2).join(EMPTY_STRING);
  const separator = insertion === lineCount ? eol : EMPTY_STRING;
  const dayHeading = day && dayIndex === -1 ? `${day}${eol}${eol}` : EMPTY_STRING;
  const prefix = projectIndex === -1 ? `${separator}${eol}${dayHeading}${project}${eol}` : separator;
  return { offset: before.length, prefix };
}

function insert(markdown: string, { offset }: Append, addition: string) {
  return `${markdown.slice(0, offset)}${addition}${markdown.slice(offset)}`;
}

export function appendHistoryTask(markdown: string, projectPath: string, taskPath: string, date?: string, id?: string) {
  const section = taskSection(projectPath, newTaskRow(taskPath, id), date);
  const eol = HISTORY_LINE_BREAK.exec(markdown)?.[0] ?? "\n";
  const append = locateAppend(markdown, section, eol, parseHistoryDocument(markdown));
  return insert(markdown, append, `${append.prefix}${section.row}${eol}`);
}

export function prepareHistoryTask(
  markdown: string, projectPath: string, taskPath: string, date: string | undefined, cache: InsertionCache, id?: string,
): HistoryInsertion | undefined {
  const section = taskSection(projectPath, newTaskRow(taskPath, id), date);
  const eol = HISTORY_LINE_BREAK.exec(markdown)?.[0] ?? "\n";
  const key = `${section.month}\n${section.day ?? EMPTY_STRING}\n${section.project}`;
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
  const hasVisibleLink = parsed.rows.some(({ reference, recordedCompletionDate, projectReference, taskId }) =>
    reference?.offset === referenceOffset && reference.link === taskPath && taskId === id &&
    (!isFullParse || (recordedCompletionDate === date && projectReference?.link === projectPath)));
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

export function addHistoryRowId(
  markdown: string, { reference, rootLine, taskId, recordedCompletionDate, projectReference }: HistoryRow,
  taskPath: string, id: string, { rows }: HistoryDocument,
) {
  if (!reference || !rootLine || taskId !== undefined) return;
  const { offset, raw } = reference;
  const link = formatTaskLink(taskPath, id);
  const updated = `${markdown.slice(0, offset)}${link}${markdown.slice(offset + raw.length)}`;
  const document = parseHistoryDocument(updated);
  if (document.rows.length !== rows.length) return;
  const row = document.rows.find((candidate) =>
    candidate.reference?.offset === offset && candidate.reference.link === taskPath && candidate.taskId === id &&
    candidate.recordedCompletionDate === recordedCompletionDate && candidate.projectReference?.link === projectReference?.link);
  if (row) return { markdown: updated, document, row };
}

export function prepareHistoryRowDate(
  markdown: string, projectPath: string, date: string, { reference, rootLine, taskId }: HistoryRow,
  { rows, obsidianComments }: HistoryDocument,
) {
  if (!reference || !rootLine) return;
  const { start, end, next } = rootLine;
  const cutsComment = obsidianComments.some((range) => {
    const { start: commentStart, end: commentEnd } = range;
    const overlaps = commentStart < end && commentEnd > start;
    return overlaps && (commentStart < start || commentEnd > end);
  });
  if (cutsComment) return;
  const row = markdown.slice(start, end);
  const rowEnd = markdown.slice(end, next);
  const eol = rowEnd || HISTORY_LINE_BREAK.exec(markdown)?.[0] || "\n";
  const remaining = `${markdown.slice(0, start)}${markdown.slice(next)}`;
  const section = taskSection(projectPath, row, date);
  const append = locateAppend(remaining, section, eol, parseHistoryDocument(remaining));
  const updated = insert(remaining, append, `${append.prefix}${row}${eol}`);
  const document = parseHistoryDocument(updated);
  const referenceOffset = append.offset + append.prefix.length + reference.offset - start;
  const isRecorded = document.rows.length === rows.length && document.rows.some((row) =>
    row.reference?.offset === referenceOffset && row.reference.raw === reference.raw &&
    row.recordedCompletionDate === date && row.taskId === taskId);
  if (isRecorded) return { markdown: updated, document };
}
