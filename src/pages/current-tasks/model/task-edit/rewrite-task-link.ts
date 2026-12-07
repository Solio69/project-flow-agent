import { EMPTY_STRING } from "../../../../shared/lib";
import { LINK_FRAGMENT_PREFIX } from "../../../../shared/lib/note-path";
import {
  TASK_LINKS_PATTERN,
  WIKI_LINK_ALIAS_SEPARATOR,
  WIKI_LINK_DELIMITERS,
} from "../parse-current-tasks.constants";
import { PRESERVED_LINE_ENDING, TASK_EDIT_COPY } from "./constants";
import { assertTaskLinkPath, rowPartIndex, TaskEditError, type TaskRow } from "./task-edit";

const { conflict } = TASK_EDIT_COPY;
const [openLink, closeLink] = WIKI_LINK_DELIMITERS;

export function rewriteTaskRowLink(row: string, link: string, path: string) {
  assertTaskLinkPath(path);
  const [match, extra] = Array.from(row?.matchAll(TASK_LINKS_PATTERN) ?? []);
  if (!match || extra) throw new TaskEditError(conflict);
  const [raw, content] = match;
  const [target] = content.split(WIKI_LINK_ALIAS_SEPARATOR, 1);
  if (target.trim() !== link) throw new TaskEditError(conflict);
  const fragmentPosition = link.indexOf(LINK_FRAGMENT_PREFIX);
  const address = fragmentPosition === -1 ? path : `${path}${link.slice(fragmentPosition)}`;
  const updated = content.replace(link, () => address);
  return { row: row.replace(raw, () => `${openLink}${updated}${closeLink}`), link: address };
}

export function rewriteTaskLink(markdown: string, { line, link }: TaskRow, path: string) {
  const parts = markdown.split(PRESERVED_LINE_ENDING);
  const index = rowPartIndex(line);
  const { row, link: address } = rewriteTaskRowLink(parts[index], link, path);
  parts[index] = row;
  return { markdown: parts.join(EMPTY_STRING), task: { line, link: address } };
}
