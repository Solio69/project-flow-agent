import { array, number, object, optional, string } from "zod/mini";
import { EMPTY_STRING } from "../../../../shared/lib";
import { HISTORY_LINE_BREAK } from "./constants";
import { parseHistoryDocument, type HistoryDocument } from "./parse-document";

const JOURNAL_PREFIX = "<!-- pfa-history-transfer ";
const JOURNAL_SUFFIX = " -->";
const schema = object({
  from: string(), to: string(), id: optional(string()),
  ctime: number(), mtime: number(), size: number(), links: array(string()),
});

export type HistoryJournal = ReturnType<typeof schema.parse>;
type JournalFile = { path: string; stat: Pick<HistoryJournal, "ctime" | "mtime" | "size"> };

export function historyJournals(markdown: string, document?: HistoryDocument) {
  const entries: { line: number; journal: HistoryJournal }[] = [];
  if (!markdown.includes(JOURNAL_PREFIX)) return entries;
  for (const { text, line } of (document ?? parseHistoryDocument(markdown)).comments) {
    if (!text.startsWith(JOURNAL_PREFIX) || !text.endsWith(JOURNAL_SUFFIX)) continue;
    try {
      const payload = text.slice(JOURNAL_PREFIX.length, -JOURNAL_SUFFIX.length);
      const { data } = schema.safeParse(JSON.parse(decodeURIComponent(payload)));
      if (data) entries.push({ line, journal: data });
    } catch {
      //TODO: Повреждённая служебная запись не подтверждает связь файлов.
    }
  }
  return entries;
}

export function matchesHistoryJournal(file: JournalFile, id: string | undefined, journal: HistoryJournal) {
  if ((file.path !== journal.to && file.path !== journal.from) || id !== journal.id) return false;
  const { ctime, mtime, size } = file.stat;
  return id !== undefined || (ctime === journal.ctime && mtime === journal.mtime && size === journal.size);
}

export function appendHistoryJournal(markdown: string, journal: HistoryJournal) {
  const eol = HISTORY_LINE_BREAK.exec(markdown)?.[0] ?? "\n";
  const separator = markdown && !HISTORY_LINE_BREAK.test(markdown.slice(-1)) ? eol : EMPTY_STRING;
  const payload = encodeURIComponent(JSON.stringify(journal));
  return `${markdown}${separator}${JOURNAL_PREFIX}${payload}${JOURNAL_SUFFIX}${eol}`;
}

export function removeHistoryJournal(markdown: string, target: HistoryJournal) {
  const parts = markdown.split(HISTORY_LINE_BREAK);
  const matches = historyJournals(markdown).filter(({ journal }) =>
    journal.to === target.to && journal.from === target.from && journal.id === target.id);
  for (const { line } of matches.reverse()) parts.splice(line * 2, 2);
  return parts.join(EMPTY_STRING);
}
