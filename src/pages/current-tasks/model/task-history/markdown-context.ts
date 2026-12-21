import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { EMPTY_STRING, SPACE } from "../../../../shared/lib";
import {
  BYTE_ORDER_MARK, FRONTMATTER_END, FRONTMATTER_START, HISTORY_LINE_BREAK, NON_LINE_BREAK, OBSIDIAN_COMMENT,
} from "./constants";

export function isEscaped(text: string, offset: number) {
  let start = offset;
  while (start > 0 && text[start - 1] === "\\") start--;
  return (offset - start) % 2 !== 0;
}

export function maskRange(text: string, start: number, end: number) {
  //TODO: Один пробел на единицу UTF-16 сохраняет смещения даже у символов вне BMP.
  return `${text.slice(0, start)}${text.slice(start, end).replace(NON_LINE_BREAK, SPACE)}${text.slice(end)}`;
}

function maskFrontmatter(markdown: string) {
  const parts = markdown.split(HISTORY_LINE_BREAK);
  if (parts[0]?.replace(BYTE_ORDER_MARK, EMPTY_STRING).trimEnd() !== FRONTMATTER_START)
    return markdown.replace(BYTE_ORDER_MARK, SPACE);
  let end = parts[0].length + (parts[1]?.length ?? 0);
  for (let index = 2; index < parts.length; index += 2) {
    const line = parts[index];
    end += line.length + (parts[index + 1]?.length ?? 0);
    const marker = line.trimEnd();
    if (marker === FRONTMATTER_START || marker === FRONTMATTER_END) break;
  }
  return maskRange(markdown, 0, end);
}

function protectedRanges(node: Nodes): { start: number; end: number }[] {
  if (node.type === "code" || node.type === "inlineCode" || node.type === "html" || node.type === "definition") {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    return start === undefined || end === undefined ? [] : [{ start, end }];
  }
  return "children" in node ? node.children.flatMap(protectedRanges) : [];
}

function nextComment(text: string, from: number) {
  let offset = text.indexOf(OBSIDIAN_COMMENT, from);
  while (offset !== -1 && isEscaped(text, offset)) offset = text.indexOf(OBSIDIAN_COMMENT, offset + 1);
  return offset;
}

export function historyMarkdownContext(markdown: string) {
  let source = maskFrontmatter(markdown);
  let tree = fromMarkdown(source);
  const obsidianComments: { start: number; end: number }[] = [];
  let opening = nextComment(source, 0);
  while (opening !== -1) {
    const ranges = protectedRanges(tree);
    for (const { start, end } of ranges) {
      if (opening >= start && opening < end) opening = nextComment(source, end);
      if (opening === -1) break;
    }
    if (opening === -1) break;
    const closing = nextComment(source, opening + OBSIDIAN_COMMENT.length);
    const end = closing === -1 ? source.length : closing + OBSIDIAN_COMMENT.length;
    obsidianComments.push({ start: opening, end });
    source = maskRange(source, opening, end);
    tree = fromMarkdown(source);
    opening = nextComment(source, end);
  }
  return { source, tree, obsidianComments };
}

export function maskObsidianComments(markdown: string) {
  if (!markdown.includes(OBSIDIAN_COMMENT)) return markdown;
  const { obsidianComments } = historyMarkdownContext(markdown);
  return obsidianComments.reduce((visible, { start, end }) => maskRange(visible, start, end), markdown);
}
