import {
  TASK_ID_COMMENT_END, TASK_ID_COMMENT_KEY, TASK_ID_COMMENT_PATTERN, TASK_ID_COMMENT_START,
} from "./constants";

export function taskIdComment(id: string) {
  return `${TASK_ID_COMMENT_START}${id}${TASK_ID_COMMENT_END}`;
}

export function readTaskIdComment(text: string) {
  const [first, duplicate] = text.matchAll(TASK_ID_COMMENT_KEY);
  if (!first) return;
  if (duplicate) return null;
  return TASK_ID_COMMENT_PATTERN.exec(text)?.[1] ?? null;
}
