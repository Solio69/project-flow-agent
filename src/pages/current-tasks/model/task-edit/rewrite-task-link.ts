import { EMPTY_STRING, SPACE } from "../../../../shared/lib";
import { ROW_TASK_ID_PATTERN } from "../task-completion/constants";
import { taskIdComment } from "../task-completion/task-id-comment";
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

export function formatTaskLink(path: string, id?: string | null, fragment = EMPTY_STRING) {
  assertTaskLinkPath(path);
  const marker = id ? `${SPACE}${taskIdComment(id)}` : EMPTY_STRING;
  return `${openLink}${path}${fragment}${closeLink}${marker}`;
}

export function isTaskLinkAliased(markdown: string, line: number) {
  const row = markdown.split(PRESERVED_LINE_ENDING)[rowPartIndex(line)];
  const [match] = row.matchAll(TASK_LINKS_PATTERN);
  return Boolean(match?.[1].includes(WIKI_LINK_ALIAS_SEPARATOR));
}

export function rewriteTaskRowLink(row: string, link: string, path: string, completionId?: string | null) {
  const [match, extra] = Array.from(row?.matchAll(TASK_LINKS_PATTERN) ?? []);
  if (!match || extra) throw new TaskEditError(conflict);
  const [raw, content] = match;
  const [target] = content.split(WIKI_LINK_ALIAS_SEPARATOR, 1);
  if (target.trim() !== link) throw new TaskEditError(conflict);
  const fragmentPosition = link.indexOf(LINK_FRAGMENT_PREFIX);
  const fragment = fragmentPosition === -1 ? EMPTY_STRING : link.slice(fragmentPosition);
  const original = completionId === undefined ? row : row.replace(ROW_TASK_ID_PATTERN, EMPTY_STRING);
  const replacement = formatTaskLink(path, completionId, fragment);
  return { row: original.replace(raw, () => replacement), link: `${path}${fragment}` };
}

export function rewriteTaskLink(markdown: string, { line, link }: TaskRow, path: string, completionId?: string | null) {
  const parts = markdown.split(PRESERVED_LINE_ENDING);
  const index = rowPartIndex(line);
  const { row, link: address } = rewriteTaskRowLink(parts[index], link, path, completionId);
  parts[index] = row;
  return { markdown: parts.join(EMPTY_STRING), task: { line, link: address } };
}
