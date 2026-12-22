import type { TFile, Vault } from "obsidian";
import { HISTORY_COPY } from "../model/task-history";
import { TaskEditError } from "../model/task-edit";
import { matchesCompletedTaskId } from "./completed-folder";
import { readTaskProperties } from "./task-note-id";

type Version = { path: string; mtime: number; size: number };
type Props = ReturnType<typeof readTaskProperties>;
type Entry = { version: Version; properties: Props; result?: { value: Awaited<Props> } };

export function createHistoryFileIndex(vault: Vault) {
  const entries = new Map<TFile, Entry>();

  function isCurrent(file: TFile, { path, mtime, size }: Version) {
    return file.path === path && file.stat.mtime === mtime && file.stat.size === size && vault.getFileByPath(path) === file;
  }

  function entryFor(file: TFile) {
    const previous = entries.get(file);
    if (previous && isCurrent(file, previous.version)) return previous;
    const { path, stat: { mtime, size } } = file;
    const version = { path, mtime, size };
    const properties = readTaskProperties(vault, file).then((value) => {
      if (!isCurrent(file, version)) throw new TaskEditError(HISTORY_COPY.missingTask);
      entry.result = { value };
      return value;
    });
    const entry: Entry = { version, properties };
    entries.set(file, entry);
    return entry;
  }

  return {
    read: (file: TFile) => entryFor(file).properties,
    discardChanged() {
      let changed = false;
      for (const [file, { version }] of entries) {
        if (isCurrent(file, version)) continue;
        entries.delete(file);
        changed = true;
      }
      return changed;
    },
    async hasDuplicateId(files: Iterable<TFile>, selected: TFile, id: string) {
      for (const candidate of files) {
        if (candidate === selected) continue;
        const { properties, result } = entryFor(candidate);
        const value = result ? result.value : await properties;
        if (value?.id === id) return true;
      }
      return false;
    },
    async verify(path: string, id?: string) {
      const file = vault.getFileByPath(path);
      if (!file || !matchesCompletedTaskId(path, id)) throw new TaskEditError(HISTORY_COPY.missingTask);
      const { version, properties } = entryFor(file);
      const assertUnchanged = () => {
        if (!isCurrent(file, version)) throw new TaskEditError(HISTORY_COPY.missingTask);
      };
      if ((await properties)?.id !== id) throw new TaskEditError(HISTORY_COPY.missingTask);
      assertUnchanged();
      return { file, assertUnchanged };
    },
  };
}

export type HistoryFileIndex = ReturnType<typeof createHistoryFileIndex>;
