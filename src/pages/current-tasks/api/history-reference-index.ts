import type { App, TFile } from "obsidian";
import { HISTORY_COPY, parseHistoryDocument, type HistoryDocument, type HistoryInsertion } from "../model/task-history";
import { TaskEditError } from "../model/task-edit";
import { isReusableCompletedPath } from "./completed-folder";
import { resolveHistoryFile } from "./read-task-history";
import { historyTaskId } from "./history-task-identity";
import { taskLinkName } from "./task-file-move-links";

type LinkedRecord = { links: string[]; dates: Set<string>; ids: Set<string> };
type RecordedId = ReturnType<typeof historyTaskId>;
type References = {
  linked: Map<TFile, Map<RecordedId, LinkedRecord>>; names: Set<string>; canonicalIds: Map<string, number>;
  anchors: Map<string, number>; document?: HistoryDocument;
};
export type HistoryAddition = { target: TFile; links: string[]; recordedDate?: string; id?: string; insertion: HistoryInsertion };
type HistoryIndexEntry = { file: TFile; markdown: string; references: References };

function rememberRecord({ linked }: References, target: TFile, link: string, id: RecordedId, date?: string) {
  const records = linked.get(target) ?? new Map<RecordedId, LinkedRecord>();
  const record = records.get(id) ?? { links: [], dates: new Set<string>(), ids: new Set<string>() };
  record.links.push(link);
  if (date) record.dates.add(date);
  if (id) record.ids.add(id);
  records.set(id, record);
  linked.set(target, records);
}

export function historyRecordFor({ linked }: References, file: TFile, id?: string) {
  const records = linked.get(file);
  if (!records) return;
  if (records.has(null)) throw new TaskEditError(HISTORY_COPY.invalidReference);
  if (isReusableCompletedPath(file.path)) return records.get(id);
  const relevant = [...records.values()];
  const [first, second] = relevant;
  if (!second) return first;
  return {
    links: relevant.flatMap(({ links }) => links),
    dates: new Set(relevant.flatMap(({ dates }) => [...dates])),
    ids: new Set(relevant.flatMap(({ ids }) => [...ids])),
  };
}

export function createHistoryReferenceIndex(app: App, path: string) {
  let latest: HistoryIndexEntry | undefined;
  let revision = 0;

  function rememberLink({ names, canonicalIds }: References, link: string, id?: string) {
    names.add(taskLinkName(link));
    if (id) canonicalIds.set(id, (canonicalIds.get(id) ?? 0) + 1);
  }

  function indexDocument(document: HistoryDocument, anchors = new Map<string, number>()): References {
    const references: References = { linked: new Map(), names: new Set(), canonicalIds: new Map(), anchors, document };
    for (const row of document.rows) {
      const { reference, recordedCompletionDate, taskId } = row;
      if (!reference) continue;
      const { link } = reference;
      const id = historyTaskId(row);
      rememberLink(references, link, taskId ?? id ?? undefined);
      const target = resolveHistoryFile(app, path, link);
      if (!target) continue;
      rememberRecord(references, target, link, id, recordedCompletionDate);
    }
    return references;
  }

  function forMarkdown(file: TFile, markdown: string, document?: HistoryDocument) {
    if (latest?.file === file && latest.markdown === markdown) return latest.references;
    return remember(file, markdown, indexDocument(document ?? parseHistoryDocument(markdown)));
  }

  function invalidate() {
    latest = undefined;
    revision++;
  }

  function remember(file: TFile, markdown: string, references: References) {
    latest = { file, markdown, references };
    return references;
  }

  return {
    forMarkdown,
    save(file: TFile, markdown: string, references: References, addition?: HistoryAddition) {
      if (!addition) return remember(file, markdown, references);
      const { target, links, recordedDate, id, insertion: { offset, length, anchor, section, document } } = addition;
      const { anchors } = references;
      const confirmed = document && new Set(document.hasDefinitions ? [] : document.singleLineRootItems.values());
      for (const [key, previous] of anchors) {
        const shifted = previous > offset ? previous + length : previous;
        if (confirmed && !confirmed.has(shifted)) anchors.delete(key);
        else anchors.set(key, shifted);
      }
      if (anchor !== undefined) anchors.set(section, anchor);
      if (document) return remember(file, markdown, indexDocument(document, anchors));
      for (const link of links) {
        rememberLink(references, link, id);
        rememberRecord(references, target, link, id, recordedDate);
      }
      return remember(file, markdown, { ...references, document: undefined });
    },
    getRevision: () => revision,
    invalidate,
    invalidateForMove(from: string, to: string) {
      const names = latest?.references.names;
      if (names?.has(taskLinkName(from)) || names?.has(taskLinkName(to))) invalidate();
    },
    confirms(links: readonly string[], target: TFile) {
      return links.some((link) => resolveHistoryFile(app, path, link) === target);
    },
  };
}

export type HistoryReferenceIndex = ReturnType<typeof createHistoryReferenceIndex>;
