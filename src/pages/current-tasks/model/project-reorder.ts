import { EMPTY_STRING } from "../../../shared/lib";
import { historyMarkdownContext } from "./task-history/markdown-context";
import { TASK_EDIT_COPY, TaskEditError } from "./task-edit";
import { isTodayGroup } from "./task-group";
import type { CurrentTaskGroup } from "./types";

const { conflict } = TASK_EDIT_COPY;
const SECTION_DEPTH = 2;
const TRAILING_LINE_BREAKS = /[\r\n]+$/u;
export const PROJECT_REORDER_COPY = {
  failed: "Не удалось изменить порядок проектов.",
  log: "Project Flow Agent: изменение порядка проектов",
} as const;

export type ReorderProject = (sourceLine: number, destinationLine: number) => Promise<void>;

function sectionHeadings(markdown: string) {
  const { tree } = historyMarkdownContext(markdown);
  return tree.children.flatMap((node) => {
    if (node.type !== "heading" || node.depth > SECTION_DEPTH || !node.position) return [];
    const { start, end } = node.position;
    if (start.offset === undefined || end.offset === undefined) return [];
    const offset = start.offset - start.column + 1;
    return [{ offset, line: start.line, text: markdown.slice(offset, end.offset) }];
  });
}

export function reorderProjectSections(
  markdown: string, groups: readonly CurrentTaskGroup[], sourceLine: number, destinationLine: number,
) {
  const headings = sectionHeadings(markdown);
  const projectLines = new Set(groups.filter((group) => !isTodayGroup(group)).map(({ line }) => line));
  const projects = headings.flatMap(({ line }, index) => {
    if (!projectLines.has(line)) return [];
    const { offset, text } = headings[index];
    const next = headings[index + 1]?.offset ?? markdown.length;
    const content = markdown.slice(offset, next).replace(TRAILING_LINE_BREAKS, EMPTY_STRING);
    return [{ line, offset, text, content }];
  });
  const from = projects.findIndex(({ line }) => line === sourceLine);
  const to = projects.findIndex(({ line }) => line === destinationLine);
  if (from < 0 || to < 0 || projects.length !== projectLines.size) throw new TaskEditError(conflict);
  if (from === to) return markdown;
  const ordered = [...projects];
  const [moved] = ordered.splice(from, 1);
  ordered.splice(to, 0, moved);

  let end = 0;
  const replacement = new Map<number, string>();
  const chunks = projects.map(({ offset, content }, index) => {
    const project = ordered[index];
    const chunk = `${markdown.slice(end, offset)}${project.content}`;
    end = offset + content.length;
    replacement.set(offset, project.text);
    return chunk;
  });
  const next = `${chunks.join(EMPTY_STRING)}${markdown.slice(end)}`;
  const nextHeadings = sectionHeadings(next);
  const hasSameSections = nextHeadings.length === headings.length && headings.every(({ offset, text }, index) =>
    nextHeadings[index].text === (replacement.get(offset) ?? text));
  if (!hasSameSections) throw new TaskEditError(conflict);
  return next;
}
