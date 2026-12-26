import { assertTaskLinkPath } from "../task-edit";
import { parseHistoryDocument } from "./parse-document";

export { HISTORY_COPY, HISTORY_ICON, TASK_HISTORY_FILE } from "./constants";
export { parseHistoryDocument, type HistoryDocument, type HistoryRow } from "./parse-document";
export { addHistoryRowId, appendHistoryTask, prepareHistoryRowDate, prepareHistoryTask, type HistoryInsertion } from "./history-insertion";

export type HistorySelection = { line: number; title: string; id?: string; notePath?: string; isHistoryTransferPending?: boolean };
export type HistoryFailure = { title: string; message: string };
export type HistoryResult = { moved: number; failures: HistoryFailure[] };
export type MoveToHistory = (selection?: HistorySelection) => Promise<HistoryResult>;
export type CleanCompleted = () => Promise<HistoryResult>;
export type RequestTaskHistory = (control: HTMLButtonElement, selection?: HistorySelection) => void;

export function parseTaskHistory(markdown: string) {
  return parseHistoryDocument(markdown).rows;
}

export function updateHistoryTargets(markdown: string, lines: ReadonlySet<number>, path: string) {
  assertTaskLinkPath(path);
  let updated = markdown;
  for (const { line, reference } of parseTaskHistory(markdown).reverse()) {
    if (!lines.has(line) || !reference) continue;
    const { target, targetOffset, isAngleLink } = reference;
    const replacement = isAngleLink === false ? path.split("/").map(encodeURIComponent).join("/") : path;
    updated = `${updated.slice(0, targetOffset)}${replacement}${updated.slice(targetOffset + target.length)}`;
  }
  return updated;
}
