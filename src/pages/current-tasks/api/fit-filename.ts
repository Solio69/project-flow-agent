import { FileSystemAdapter, Platform, type DataAdapter } from "obsidian";
import { EMPTY_STRING } from "../../../shared/lib";
import { VAULT_PATH_SEPARATOR } from "../../../shared/lib/note-path";
import { FILENAME_LIMIT, WINDOWS_PATH_LIMIT } from "./constants";

export function fitFilename(adapter: DataAdapter, parent: string, stem: string, suffix: string, prefix = EMPTY_STRING) {
  const encoder = new TextEncoder();
  const isWindows = Platform.isWin && adapter instanceof FileSystemAdapter;
  const lengthOf = (value: string) => isWindows ? value.length : encoder.encode(value).byteLength;
  const limit = isWindows
    ? Math.min(FILENAME_LIMIT, WINDOWS_PATH_LIMIT - adapter.getBasePath().length - VAULT_PATH_SEPARATOR.length - parent.length)
    : FILENAME_LIMIT;
  let remaining = limit - lengthOf(prefix) - lengthOf(suffix);
  if (remaining < 0) return;
  let readable = EMPTY_STRING;
  for (const { segment } of new Intl.Segmenter().segment(stem)) {
    const length = lengthOf(segment);
    if (length > remaining) break;
    readable = `${readable}${segment}`;
    remaining -= length;
  }
  if (!readable && !prefix) return;
  return `${prefix}${readable}${suffix}`;
}
