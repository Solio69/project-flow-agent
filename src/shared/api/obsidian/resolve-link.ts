import { parseLinktext, type App } from "obsidian";
import { MARKDOWN_EXTENSION_PATTERN, VAULT_PATH_SEPARATOR } from "../../lib/note-path";

export function resolveLink({ metadataCache, vault }: App, sourcePath: string, link: string) {
  const { path, subpath } = parseLinktext(link);
  if (!path) return { file: vault.getFileByPath(sourcePath), path, subpath };
  const isFullPath = MARKDOWN_EXTENSION_PATTERN.test(path) && path.includes(VAULT_PATH_SEPARATOR);
  const exact = isFullPath ? vault.getFileByPath(path) : undefined;
  const file = exact ?? metadataCache.getFirstLinkpathDest(path, sourcePath);
  return { file, path, subpath };
}
