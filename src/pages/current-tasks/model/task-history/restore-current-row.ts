import { EMPTY_STRING } from "../../../../shared/lib";
import { PRESERVED_LINE_ENDING, rowPartIndex, TASK_EDIT_COPY, TaskEditError, type TaskRow } from "../task-edit";
import { parseCurrentTasks } from "../parse-current-tasks";
import type { CurrentTaskGroup } from "../types";

const { conflict } = TASK_EDIT_COPY;

export function prepareHistoryRowRestore(markdown: string, group: CurrentTaskGroup, task: TaskRow) {
  const original = markdown.split(PRESERVED_LINE_ENDING);
  const row = original[rowPartIndex(task.line)];
  const heading = original[rowPartIndex(group.line)];
  const index = group.tasks.findIndex(({ line }) => line === task.line);
  const previous = group.tasks[index - 1]?.link;
  const next = group.tasks[index + 1]?.link;
  const lineEnding = original[rowPartIndex(task.line) + 1] ?? original[1];
  if (!row || !heading || !lineEnding || index === -1) throw new TaskEditError(conflict);

  return (current: string, matchesFile: (link: string) => boolean) => {
    const { groups } = parseCurrentTasks(current);
    if (groups.some(({ tasks }) => tasks.some(({ link }) => link && matchesFile(link)))) return current;
    const [target, ambiguous] = groups.filter(({ kind, link }) => kind === group.kind && link === group.link);
    if (ambiguous) throw new TaskEditError(conflict);
    if (!target) {
      const gap = current.endsWith(lineEnding) ? lineEnding : `${lineEnding}${lineEnding}`;
      return `${current}${gap}${heading}${lineEnding}${row}${lineEnding}`;
    }

    const parts = current.split(PRESERVED_LINE_ENDING);
    const successor = next && target.tasks.find(({ link }) => link === next);
    const predecessor = previous && target.tasks.find(({ link }) => link === previous);
    if (successor) parts.splice(rowPartIndex(successor.line), 0, row, lineEnding);
    else {
      const anchor = predecessor || target.tasks[index - 1];
      parts.splice(rowPartIndex(anchor?.line ?? target.line) + 1, 0, lineEnding, row);
    }
    return parts.join(EMPTY_STRING);
  };
}
