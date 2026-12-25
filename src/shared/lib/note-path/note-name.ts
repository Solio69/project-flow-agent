import { LINK_FRAGMENT_PREFIX, MARKDOWN_EXTENSION_PATTERN } from "./constants";
import { filenameAt } from "./vault-path";

export function noteName(link: string) {
  const [path] = link.split(LINK_FRAGMENT_PREFIX, 1);
  return filenameAt(path).replace(MARKDOWN_EXTENSION_PATTERN, "");
}
