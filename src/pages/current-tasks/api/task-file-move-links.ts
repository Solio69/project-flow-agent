import { parseLinktext, type App, type TFile } from "obsidian";
import { resolveLink } from "../../../shared/api/obsidian";
import { EMPTY_STRING } from "../../../shared/lib";
import { LINK_FRAGMENT_PREFIX, MARKDOWN_EXTENSION_PATTERN, noteName, VAULT_PATH_SEPARATOR } from "../../../shared/lib/note-path";
import { TASK_LINKS_PATTERN, WIKI_LINK_ALIAS_SEPARATOR } from "../model/parse-current-tasks.constants";
import { PRESERVED_LINE_ENDING } from "../model/task-edit";

export function isLinkToTaskPath(link: string, taskPath: string) {
  const [path] = link.split(LINK_FRAGMENT_PREFIX, 1);
  return path.replace(MARKDOWN_EXTENSION_PATTERN, EMPTY_STRING) ===
    taskPath.replace(MARKDOWN_EXTENSION_PATTERN, EMPTY_STRING);
}

export function matchesTaskFile(app: App, sourcePath: string, link: string, file: TFile) {
  const { file: linked } = resolveLink(app, sourcePath, link);
  return linked ? linked === file : isLinkToTaskPath(link, file.path);
}

export function taskLinkName(link: string) {
  const { path } = parseLinktext(link);
  return noteName(path.replaceAll("\\", VAULT_PATH_SEPARATOR).trim())?.normalize().toLowerCase() ?? EMPTY_STRING;
}

function splitWikiLink(contents: string) {
  const [target] = contents.split(WIKI_LINK_ALIAS_SEPARATOR, 1);
  const [path] = target.split(LINK_FRAGMENT_PREFIX, 1);
  return { link: target.trim(), suffix: contents.slice(path.trimEnd().length) };
}

export function captureTaskLinkChanges(
  app: App, sourcePath: string, before: string, files: ReadonlySet<TFile>, isCandidate?: (link: string) => boolean,
) {
  const references = Array.from(before.matchAll(TASK_LINKS_PATTERN), ([raw, contents]) => {
    const { link, suffix } = splitWikiLink(contents);
    if (isCandidate && !isCandidate(link)) return { raw, suffix };
    const { file: linked } = resolveLink(app, sourcePath, link);
    const file = linked && files.has(linked) && !PRESERVED_LINE_ENDING.test(contents) ? linked : undefined;
    return { raw, suffix, file };
  });

  return (current: string) => {
    let index = 0;
    const normalized = current.replace(TASK_LINKS_PATTERN, (raw: string, contents: string) => {
      const original = references[index++];
      if (!original?.file || original.raw === raw || PRESERVED_LINE_ENDING.test(contents)) return raw;

      const { link, suffix } = splitWikiLink(contents);
      const isSameReference = suffix === original.suffix && matchesTaskFile(app, sourcePath, link, original.file);
      return isSameReference ? original.raw : raw;
    });
    return normalized === before;
  };
}
