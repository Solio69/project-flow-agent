import type { List, Nodes, PhrasingContent } from "mdast";
import { noteName } from "../../../../shared/lib/note-path";
import { periodDateSchema } from "../period-properties";
import { readTaskIdComment } from "../task-completion";
import {
  HISTORY_CHECKBOX, HISTORY_EXTERNAL_LINK, HISTORY_HEADING, HISTORY_ISO_HEADING, HISTORY_LINE_BREAK,
  HISTORY_LINK_ESCAPE, HISTORY_MARKDOWN_DESTINATION, HISTORY_MONTH_HEADING, HISTORY_WIKI_LINK,
  LEGACY_HISTORY_PERIOD, LEGACY_HISTORY_RANGE, MONTH_LENGTH,
} from "./constants";
import { historyMarkdownContext, isEscaped, maskRange } from "./markdown-context";

export type HistoryReference = {
  link: string; raw: string; target: string; offset: number; targetOffset: number; isAngleLink?: boolean; hasExplicitTitle: boolean;
};
export type HistoryRow = {
  line: number; title: string; reference?: HistoryReference; project?: string; projectReference?: HistoryReference;
  taskId?: string | null;
  historyMonth?: string; historyDay?: string; recordedCompletionDate?: string;
  rootLine?: { start: number; end: number; next: number };
};
type InlineReference = { title?: string; reference?: HistoryReference };
type HistoryHeading = { index: number; text: string; depth: number };

function markdownReference(node: Extract<PhrasingContent, { type: "link" }>, markdown: string, start: number, end: number) {
  const labelEnd = node.children[node.children.length - 1]?.position?.end.offset ?? start + 1;
  const close = markdown.indexOf("](", labelEnd);
  if (close === -1 || close >= end) return;
  const raw = markdown.slice(start, end);
  const destination = HISTORY_MARKDOWN_DESTINATION.exec(markdown.slice(close, end));
  if (!destination || HISTORY_LINE_BREAK.test(raw)) return;
  const [, anglePath, inlinePath] = destination;
  const target = anglePath ?? inlinePath;
  const title = markdown.slice(start + 1, close);
  const path = target.replace(HISTORY_LINK_ESCAPE, "$1");
  if (HISTORY_EXTERNAL_LINK.test(path)) return { title };
  let link = node.url;
  try {
    link = decodeURIComponent(link);
  } catch {
    //TODO: Сохраняем адрес с буквальным процентом.
  }
  const targetOffset = close + destination[0].length - target.length - (anglePath === undefined ? 0 : 1);
  return { title, reference: { link, raw, target, offset: start, targetOffset, isAngleLink: anglePath !== undefined, hasExplicitTitle: true } };
}

function wikiReference(markdown: string, source: string, from: number, to: number): InlineReference | undefined {
  if (to <= from) return;
  const text = source.slice(from, to);
  for (const match of text.matchAll(HISTORY_WIKI_LINK)) {
    const [raw, target, alias] = match;
    const offset = from + match.index;
    if (isEscaped(markdown, offset) || raw !== markdown.slice(offset, offset + raw.length)) continue;
    const title = alias ?? noteName(target);
    return {
      title,
      reference: { link: target.trim(), raw, target, offset, targetOffset: offset + 2, hasExplicitTitle: Boolean(alias?.trim()) },
    };
  }
}

function* nonTextNodes(nodes: readonly PhrasingContent[]): Generator<PhrasingContent> {
  for (const node of nodes) {
    if (node.type === "emphasis" || node.type === "strong") yield* nonTextNodes(node.children);
    else if (node.type !== "text") yield node;
  }
}

function inlineReference(nodes: readonly PhrasingContent[], markdown: string, source: string, from: number): InlineReference | undefined {
  const endOfInline = nodes[nodes.length - 1]?.position?.end.offset;
  if (endOfInline === undefined) return;
  let cursor = from;
  for (const node of nonTextNodes(nodes)) {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return;
    if (end <= from) continue;
    const wiki = wikiReference(markdown, source, cursor, start);
    if (wiki) return wiki;
    if (node.type === "link" && start >= from && markdown.slice(start, end) === source.slice(start, end)) {
      const link = markdownReference(node, markdown, start, end);
      if (link) return link;
    }
    cursor = end;
  }
  return wikiReference(markdown, source, cursor, endOfInline);
}

function inlineTaskId(nodes: readonly PhrasingContent[], reference: HistoryReference, line: number, source: string) {
  const linkEnd = reference.offset + reference.raw.length;
  let taskId: string | null | undefined;
  for (const child of nodes) {
    if (child.type !== "html") continue;
    const { position, value } = child;
    if (position?.start.line !== line || position.end.line !== line) continue;
    const { start, end } = position;
    if (start.offset === undefined || start.offset < linkEnd || source.slice(start.offset, end.offset) !== value) continue;
    const id = readTaskIdComment(value);
    if (id === undefined) continue;
    if (taskId !== undefined || source.slice(linkEnd, start.offset).trim()) return null;
    taskId = id;
  }
  return taskId;
}

function containsDefinition(node: Nodes): boolean {
  return node.type === "definition" || ("children" in node && node.children.some(containsDefinition));
}

function legacyHistoryMonth(heading: string) {
  const range = LEGACY_HISTORY_RANGE.exec(heading);
  if (!range) return;
  const [, firstDay, firstMonth, firstYear, lastDay, lastMonth, lastYear] = range;
  const year = firstYear ?? lastYear;
  if (!year || firstMonth !== lastMonth || (firstYear && lastYear && firstYear !== lastYear)) return;
  const month = `${year}-${firstMonth}`;
  const start = `${month}-${firstDay}`;
  const end = `${month}-${lastDay}`;
  if (HISTORY_MONTH_HEADING.test(month) && start <= end && periodDateSchema.safeParse(start).success && periodDateSchema.safeParse(end).success)
    return month;
}

export function parseHistoryDocument(markdown: string) {
  const { source, tree, obsidianComments } = historyMarkdownContext(markdown);
  const rows: HistoryRow[] = [];
  const headings: HistoryHeading[] = [];
  const singleLineRootItems = new Map<number, number>();
  const comments: { line: number; text: string }[] = [];
  let project: string | undefined;
  let projectReference: HistoryReference | undefined;
  let isLegacyPeriod = false;
  let explicitMonth: string | undefined;
  let legacyMonth: string | undefined;
  let dayHeading: { depth: number; date: string } | undefined;

  function readList(list: List, isRoot: boolean) {
    for (const item of list.children) {
      const [paragraph] = item.children;
      const line = item.position?.start.line;
      const isTaskText = paragraph?.type === "paragraph" || paragraph?.type === "heading";
      if (line && isTaskText && paragraph.position?.start.line === line) {
        const start = paragraph.position.start.offset ?? 0;
        const end = paragraph.position.end.offset ?? start;
        const fragment = source.slice(start, end);
        const checkbox = HISTORY_CHECKBOX.exec(fragment)?.[0];
        if (checkbox) {
          const taskStart = start + checkbox.length;
          let text = fragment.split(HISTORY_LINE_BREAK, 1)[0];
          for (const child of paragraph.children) {
            if (child.type !== "html" || child.position?.start.line !== line) continue;
            const htmlStart = child.position.start.offset ?? start;
            const htmlEnd = child.position.end.offset ?? htmlStart;
            text = maskRange(text, htmlStart - start, htmlEnd - start);
          }
          const task = text.slice(checkbox.length).trim();
          const link = paragraph.type === "paragraph" ? inlineReference(paragraph.children, markdown, source, taskStart) : undefined;
          const { title, reference } = link ?? {};
          const taskId = reference && inlineTaskId(paragraph.children, reference, line, source);
          let rootLine: HistoryRow["rootLine"];
          if (isRoot && item.position?.end.line === line && item.position.start.column === 1 && reference) {
            const start = item.position.start.offset ?? 0;
            const end = item.position.end.offset ?? start;
            const separator = HISTORY_LINE_BREAK.exec(source.slice(end));
            const lineEnd = separator ? end + separator.index : source.length;
            const next = lineEnd + (separator?.[0].length ?? 0);
            rootLine = { start, end: lineEnd, next };
            if (separator?.index === 0) singleLineRootItems.set(reference.offset, next);
          }
          if (task || reference) rows.push({
            line, title: title ?? task, reference, project, projectReference, taskId,
            historyMonth: explicitMonth ?? legacyMonth, historyDay: dayHeading?.date,
            recordedCompletionDate: explicitMonth ? dayHeading?.date : undefined, rootLine,
          });
        }
      }
      for (const child of item.children) if (child.type === "list") readList(child, false);
    }
  }

  for (const node of tree.children) {
    if (!node.position) continue;
    const { start, end } = node.position;
    if (node.type === "heading") {
      const text = source.slice(start.offset, end.offset).trim();
      const title = HISTORY_HEADING.exec(text)?.[2] ?? text;
      const { depth } = node;
      headings.push({ index: start.line - 1, text, depth });
      if (depth <= 2) {
        project = undefined;
        projectReference = undefined;
        isLegacyPeriod = LEGACY_HISTORY_PERIOD.test(title);
        explicitMonth = depth === 2 && HISTORY_MONTH_HEADING.test(title) ? title : undefined;
        legacyMonth = isLegacyPeriod ? legacyHistoryMonth(title) : undefined;
        dayHeading = undefined;
      } else if (HISTORY_ISO_HEADING.test(title)) {
        project = undefined;
        projectReference = undefined;
        const month = title.slice(0, MONTH_LENGTH);
        const isWithinSection = isLegacyPeriod || (depth === 3 && explicitMonth === month);
        dayHeading = isWithinSection && HISTORY_MONTH_HEADING.test(month) && periodDateSchema.safeParse(title).success
          ? { depth, date: title } : undefined;
      } else {
        if (dayHeading && depth <= dayHeading.depth) dayHeading = undefined;
        const label = inlineReference(node.children, markdown, source, start.offset ?? 0);
        project = label?.title ?? title;
        projectReference = label?.reference;
      }
    }
    if (node.type === "list") readList(node, true);
    if (node.type === "html" && start.line === end.line) comments.push({ line: start.line - 1, text: node.value.trim() });
  }
  return { rows, headings, singleLineRootItems, comments, obsidianComments, hasDefinitions: containsDefinition(tree) };
}

export type HistoryDocument = ReturnType<typeof parseHistoryDocument>;
