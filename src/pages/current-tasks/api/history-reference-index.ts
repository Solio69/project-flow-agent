import type { App, TFile } from "obsidian";
import { parseHistoryDocument, type HistoryDocument, type HistoryInsertion } from "../model/task-history";
import { resolveHistoryFile } from "./read-task-history";
import { taskLinkName } from "./task-file-move-links";

type References = { linked: Map<TFile, string[]>; names: Set<string>; anchors: Map<string, number>; document?: HistoryDocument };
type Addition = { target: TFile; links: string[]; insertion: HistoryInsertion };
type HistoryIndexEntry = { file: TFile; markdown: string; references: References };

export function createHistoryReferenceIndex(app: App, path: string) {
  let latest: HistoryIndexEntry | undefined;
  let revision = 0;

  function indexDocument(document: HistoryDocument, anchors = new Map<string, number>()): References {
    const references: References = { linked: new Map(), names: new Set(), anchors, document };
    for (const { reference } of document.rows) {
      if (!reference) continue;
      const { link } = reference;
      references.names.add(taskLinkName(link));
      const target = resolveHistoryFile(app, path, link);
      if (!target) continue;
      const links = references.linked.get(target);
      if (links) links.push(link);
      else references.linked.set(target, [link]);
    }
    return references;
  }

  function forMarkdown(file: TFile, markdown: string) {
    if (latest?.file === file && latest.markdown === markdown) return latest.references;
    return remember(file, markdown, indexDocument(parseHistoryDocument(markdown)));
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
    save(file: TFile, markdown: string, references: References, addition?: Addition) {
      if (!addition) return remember(file, markdown, references);
      const { target, links, insertion: { offset, length, anchor, section, document } } = addition;
      const { anchors } = references;
      const confirmed = document && new Set(document.hasDefinitions ? [] : document.singleLineRootItems.values());
      for (const [key, previous] of anchors) {
        const shifted = previous > offset ? previous + length : previous;
        if (confirmed && !confirmed.has(shifted)) anchors.delete(key);
        else anchors.set(key, shifted);
      }
      if (anchor !== undefined) anchors.set(section, anchor);
      if (document) return remember(file, markdown, indexDocument(document, anchors));
      links.forEach((link) => references.names.add(taskLinkName(link)));
      references.linked.set(target, links);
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
