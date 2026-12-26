import { VAULT_PATH_SEPARATOR } from "./constants";

export function filenameAt(path: string) {
  return path.slice(path.lastIndexOf(VAULT_PATH_SEPARATOR) + VAULT_PATH_SEPARATOR.length);
}

export function vaultParentPath(path: string) {
  const lastSeparator = path.lastIndexOf(VAULT_PATH_SEPARATOR);
  if (lastSeparator > 0) return path.slice(0, lastSeparator);
}
