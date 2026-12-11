import type { App, TAbstractFile } from "obsidian";
import { MARKDOWN_EXTENSION_PATTERN } from "../../../shared/lib/note-path";
import { METADATA_CHANGED, SOURCE_PATHS, VAULT_EVENTS } from "./constants";

const { create, modify, remove, rename } = VAULT_EVENTS;

export function watchCurrentTasks(
  app: App,
  isRelated: (path: string) => boolean,
  refresh: () => void,
  isMissingHistoryTarget: (path: string) => boolean,
): () => void {
  const { vault, metadataCache } = app;
  const matches = (path: string) =>
    SOURCE_PATHS.includes(path) || isRelated(path);
  const check = ({ path }: TAbstractFile, oldPath?: string) => {
    if ((oldPath !== undefined && matches(oldPath)) || matches(path)) refresh();
  };
  const isPending = (path: string) => MARKDOWN_EXTENSION_PATTERN.test(path) && isMissingHistoryTarget(path);
  const checkArrival = (file: TAbstractFile) => {
    if (isPending(file.path)) refresh();
    else check(file);
  };
  const indexed = metadataCache.on(METADATA_CHANGED, ({ path }) => {
    if (isPending(path)) refresh();
  });
  const refs = [
    vault.on(create, checkArrival),
    vault.on(modify, check),
    vault.on(remove, check),
    vault.on(rename, (file, oldPath) => {
      if (isPending(file.path)) refresh();
      else check(file, oldPath);
    }),
  ];
  return () => {
    refs.forEach((ref) => vault.offref(ref));
    metadataCache.offref(indexed);
  };
}
