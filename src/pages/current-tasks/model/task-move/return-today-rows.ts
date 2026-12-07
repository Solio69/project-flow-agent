import { EMPTY_STRING } from "../../../../shared/lib";
import {
  assertFreeTaskGap, assertWritableGroup, markdownEndBoundary, PRESERVED_LINE_ENDING, readEditableList,
  rewriteTaskRowLink, rowPartIndex, SECTION_GAP_OPTIONS, TASK_EDIT_COPY, TaskEditError,
} from "../task-edit";
import { isTodayGroup } from "../task-group";
import { TASK_MOVE_COPY } from "./constants";

const { conflict } = TASK_EDIT_COPY;
const { todaySection, projectSection } = TASK_MOVE_COPY;

export type DisbandToday = () => Promise<{ ok: true } | { ok: false; message: string }>;
export type TodayReturn = { line: number; projectLine: number; taskPath?: string };

export function returnTodayRows(markdown: string, returns: readonly TodayReturn[]) {
  const { groups, diagnostics } = readEditableList(markdown);
  const [today, duplicate] = groups.filter(isTodayGroup);
  if (!today || duplicate) throw new TaskEditError(todaySection);
  assertWritableGroup(today, diagnostics);
  const { line: todayLine, tasks, nextHeadingLine } = today;
  if (tasks.length !== returns.length) throw new TaskEditError(conflict);

  const parts = markdown.split(PRESERVED_LINE_ENDING);
  const endOfDocument = markdownEndBoundary(parts);
  const returnsByLine = new Map(returns.map((entry) => [entry.line, entry]));
  const insertions = new Map<number, string[]>();
  const gaps: number[] = [todayLine];
  for (const { line, link } of tasks) {
    const entry = returnsByLine.get(line);
    if (!entry || !link) throw new TaskEditError(conflict);
    const { projectLine, taskPath } = entry;
    const row = parts[rowPartIndex(line)];
    const returnedRow = taskPath ? rewriteTaskRowLink(row, link, taskPath).row : row;
    const previous = insertions.get(projectLine);
    if (previous) previous.push(returnedRow);
    else insertions.set(projectLine, [returnedRow]);
    gaps.push(line);
  }
  gaps.push(nextHeadingLine ?? endOfDocument);
  for (let index = 1; index < gaps.length; index++)
    assertFreeTaskGap(parts, gaps[index - 1], gaps[index], SECTION_GAP_OPTIONS);

  for (const headingLine of insertions.keys()) {
    const project = groups.find(({ line }) => line === headingLine);
    if (!project || isTodayGroup(project)) throw new TaskEditError(projectSection);
    assertWritableGroup(project, diagnostics);
    const nextLine = project.tasks[0]?.line ?? project.nextHeadingLine ?? endOfDocument;
    assertFreeTaskGap(parts, headingLine, nextLine, SECTION_GAP_OPTIONS);
  }

  const updated: string[] = [];
  for (let line = 1; line < endOfDocument; line++) {
    if (returnsByLine.has(line)) continue;
    const index = rowPartIndex(line);
    const previousEnding = parts[index - 1];
    updated.push(previousEnding ?? EMPTY_STRING, parts[index]);
    const rows = insertions.get(line);
    if (!rows) continue;
    const lineEnding = parts[index + 1] ?? previousEnding;
    if (!lineEnding) throw new TaskEditError(conflict);
    for (const row of rows) updated.push(lineEnding, row);
  }
  return updated.join(EMPTY_STRING);
}
