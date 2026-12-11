import type { List, Nodes, PhrasingContent } from "mdast";
import { EMPTY_STRING } from "../../../../shared/lib";
import { noteName } from "../../../../shared/lib/note-path";
import {
  HISTORY_CHECKBOX, HISTORY_EXTERNAL_LINK, HISTORY_HEADING, HISTORY_ISO_HEADING, HISTORY_LINE_BREAK,
  HISTORY_LINK_ESCAPE, HISTORY_MARKDOWN_DESTINATION, HISTORY_WIKI_LINK, LEGACY_HISTORY_PERIOD,
} from "./constants";
import { historyMarkdownContext, isEscaped, maskRange } from "./markdown-context";

export type HistoryReference = { link: string; raw: string; target: string; offset: number; targetOffset: number; isAngleLink?: boolean };
export type HistoryPeriodContext = { line: number; label: string };
export type HistoryRow = {
  line: number; title: string; reference?: HistoryReference; project?: string; projectReference?: HistoryReference;
  legacyPeriod?: HistoryPeriodContext; legacyDate?: string;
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
  return { title, reference: { link, raw, target, offset: start, targetOffset, isAngleLink: anglePath !== undefined } };
}

function wikiReference(markdown: string, source: string, from: number, to: number): InlineReference | undefined {
  if (to <= from) return;
  const text = source.slice(from, to);
  for (const match of text.matchAll(HISTORY_WIKI_LINK)) {
    const [raw, target, alias] = match;
    const offset = from + match.index;
    if (isEscaped(markdown, offset) || raw !== markdown.slice(offset, offset + raw.length)) continue;
    const title = alias ?? noteName(target);
    return { title, reference: { link: target.trim(), raw, target, offset, targetOffset: offset + 2 } };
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

function containsDefinition(node: Nodes): boolean {
  return node.type === "definition" || ("children" in node && node.children.some(containsDefinition));
}

export function parseHistoryDocument(markdown: string) {
  const { source, tree } = historyMarkdownContext(markdown);
  const rows: HistoryRow[] = [];
  const headings: HistoryHeading[] = [];
  const singleLineRootItems = new Map<number, number>();
  const comments: { line: number; text: string }[] = [];
  let project: string | undefined;
  let projectReference: HistoryReference | undefined;
  let legacyPeriod: HistoryPeriodContext | undefined;
  let legacyDate: { depth: number; label: string } | undefined;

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
          if (task || reference) rows.push({ line, title: title ?? task, reference, project, projectReference, legacyPeriod, legacyDate: legacyDate?.label });
          if (isRoot && item.position?.end.line === line && item.position.start.column === 1 && reference) {
            const end = item.position.end.offset ?? start;
            const separator = HISTORY_LINE_BREAK.exec(source.slice(end));
            if (separator?.index === 0) singleLineRootItems.set(reference.offset, end + separator[0].length);
          }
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
        legacyPeriod = LEGACY_HISTORY_PERIOD.test(title) ? { line: start.line, label: title } : undefined;
        legacyDate = undefined;
      } else if (HISTORY_ISO_HEADING.test(title)) {
        project = undefined;
        projectReference = undefined;
        legacyDate = legacyPeriod ? { depth, label: title } : undefined;
      } else {
        if (legacyDate && depth <= legacyDate.depth) legacyDate = undefined;
        const label = inlineReference(node.children, markdown, source, start.offset ?? 0);
        project = label?.title ?? title;
        projectReference = label?.reference;
      }
    }
    if (node.type === "list") readList(node, true);
    if (node.type === "html" && start.line === end.line) comments.push({ line: start.line - 1, text: node.value.trim() });
  }
  return { rows, headings, singleLineRootItems, comments, hasDefinitions: containsDefinition(tree) };
}

export type HistoryDocument = ReturnType<typeof parseHistoryDocument>;
