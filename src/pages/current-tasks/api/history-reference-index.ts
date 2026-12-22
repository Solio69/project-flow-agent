import type { App, TFile } from "obsidian";
import { parseHistoryDocument, type HistoryDocument, type HistoryInsertion } from "../model/task-history";
import { completedTaskIdAt } from "./completed-folder";
import { resolveHistoryFile } from "./read-task-history";
import { taskLinkName } from "./task-file-move-links";

type LinkedRecord = { links: string[]; dates: Set<string> };
type References = {
  linked: Map<TFile, LinkedRecord>; names: Set<string>; canonicalIds: Map<string, number>;
  anchors: Map<string, number>; document?: HistoryDocument;
};
export type HistoryAddition = { target: TFile; links: string[]; recordedDate?: string; insertion: HistoryInsertion };
type HistoryIndexEntry = { file: TFile; markdown: string; references: References };

export function createHistoryReferenceIndex(app: App, path: string) {
  let latest: HistoryIndexEntry | undefined;
  let revision = 0;

  function rememberLink({ names, canonicalIds }: References, link: string) {
    names.add(taskLinkName(link));
    const id = completedTaskIdAt(link);
    if (id) canonicalIds.set(id, (canonicalIds.get(id) ?? 0) + 1);
  }

  function indexDocument(document: HistoryDocument, anchors = new Map<string, number>()): References {
    const references: References = { linked: new Map(), names: new Set(), canonicalIds: new Map(), anchors, document };
    for (const { reference, recordedCompletionDate } of document.rows) {
      if (!reference) continue;
      const { link } = reference;
      rememberLink(references, link);
      const target = resolveHistoryFile(app, path, link);
      if (!target) continue;
      const record = references.linked.get(target) ?? { links: [], dates: new Set<string>() };
      record.links.push(link);
      if (recordedCompletionDate) record.dates.add(recordedCompletionDate);
      references.linked.set(target, record);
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
      const { target, links, recordedDate, insertion: { offset, length, anchor, section, document } } = addition;
      const { anchors } = references;
      const confirmed = document && new Set(document.hasDefinitions ? [] : document.singleLineRootItems.values());
      for (const [key, previous] of anchors) {
        const shifted = previous > offset ? previous + length : previous;
        if (confirmed && !confirmed.has(shifted)) anchors.delete(key);
        else anchors.set(key, shifted);
      }
      if (anchor !== undefined) anchors.set(section, anchor);
      if (document) return remember(file, markdown, indexDocument(document, anchors));
      links.forEach((link) => rememberLink(references, link));
      references.linked.set(target, { links, dates: new Set(recordedDate ? [recordedDate] : []) });
      return remember(file, markdown, { ...references, document: undefined });
    },
    getRevision: () => revision,
    invalidate,
    invalidateForMove(file: TFile) {
      if (latest?.references.names.has(taskLinkName(file.path))) invalidate();
    },
    confirms(links: readonly string[], target: TFile) {
      return links.some((link) => resolveHistoryFile(app, path, link) === target);
    },
  };
}

export type HistoryReferenceIndex = ReturnType<typeof createHistoryReferenceIndex>;
