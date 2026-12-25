import type { Vault } from "obsidian";
import { MARKDOWN_EXTENSION, VAULT_PATH_SEPARATOR } from "../../../../shared/lib/note-path";
import { PROJECT_INBOX, taskFilename } from "../../model/task-create";
import { FIRST_SESSION_NUMBER, SESSION_NUMBER_SUFFIX } from "../../model/task-create/constants";
import { PROJECT_WORK } from "../../model/task-move";
import { isTaskFilenameOccupied, taskFilenameKey } from "./creation-target";

type SessionFilenameOptions = {
  preferredFilename?: string;
  excludePath?: string;
  reservedFilenames?: ReadonlySet<string>;
};

function sessionNumber(filename?: string) {
  const suffix = filename?.match(SESSION_NUMBER_SUFFIX)?.[1];
  const number = Number(suffix);
  return Number.isSafeInteger(number) ? number : undefined;
}

function sessionStem(title: string) {
  return taskFilename(title).slice(0, -MARKDOWN_EXTENSION.length);
}

function formatSessionFilename(stem: string, number: number) {
  return `${stem} (${number})${MARKDOWN_EXTENSION}`;
}

export function numberedSessionFilename(title: string, previous: unknown) {
  const preferred = typeof previous === "string" ? sessionNumber(previous) : undefined;
  return formatSessionFilename(sessionStem(title), preferred ?? FIRST_SESSION_NUMBER);
}

export function isSessionFilename(title: string, filename: string) {
  const number = sessionNumber(filename);
  return number !== undefined && formatSessionFilename(sessionStem(title), number) === filename;
}

export async function isSessionFilenameOccupied(vault: Vault, projectFolderPath: string, filename: string, excludePath?: string) {
  for (const name of [PROJECT_INBOX, PROJECT_WORK]) {
    const folderPath = `${projectFolderPath}${VAULT_PATH_SEPARATOR}${name}`;
    const path = `${folderPath}${VAULT_PATH_SEPARATOR}${filename}`;
    if (await isTaskFilenameOccupied(vault, vault.getFolderByPath(folderPath), filename, path, excludePath)) return true;
  }
  return false;
}

export async function chooseSessionFilename(
  vault: Vault, projectFolderPath: string, title: string,
  { preferredFilename, excludePath, reservedFilenames }: SessionFilenameOptions = {},
) {
  const stem = sessionStem(title);
  const reserved = new Set(Array.from(reservedFilenames ?? [], taskFilenameKey));
  const isOccupied = (filename: string) => reserved.has(taskFilenameKey(filename)) ||
    isSessionFilenameOccupied(vault, projectFolderPath, filename, excludePath);
  const preferred = sessionNumber(preferredFilename);
  if (preferred !== undefined) {
    const filename = formatSessionFilename(stem, preferred);
    if (!await isOccupied(filename)) return filename;
  }
  for (let number = FIRST_SESSION_NUMBER; ; number++) {
    const filename = formatSessionFilename(stem, number);
    if (!await isOccupied(filename)) return filename;
  }
}
