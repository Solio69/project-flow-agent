import { isFiniteNumber, isRecord, isString } from "../../../../shared/lib";
import { LINK_FRAGMENT_PREFIX } from "../../../../shared/lib/note-path";
import { HISTORY_MONTH_SELECTOR, HISTORY_NOTE_LINK_SELECTOR, HISTORY_PAGE_SELECTOR, HISTORY_ROW_SELECTOR, TOP_SCROLL } from "./constants";

type HistoryFocus = { link: string; line?: number; title?: string };

export type HistoryNoteOrigin = { line: number; title: string; openMonths: string[] };
export type HistoryPosition = { scrollTop: number; focus?: HistoryFocus; openMonths?: string[] };
export type OpenHistoryNote = (link: string, forceNewTab?: boolean, origin?: HistoryNoteOrigin) => Promise<void>;

export function readHistoryPosition(value: unknown): HistoryPosition | undefined {
  if (!isRecord(value) || !isFiniteNumber(value.scrollTop)) return;
  const { scrollTop, focus, openMonths } = value;
  const savedFocus = isRecord(focus) && isString(focus.link) ? {
    link: focus.link,
    line: isFiniteNumber(focus.line) ? focus.line : undefined,
    title: isString(focus.title) ? focus.title : undefined,
  } : undefined;
  const savedMonths = Array.isArray(openMonths) && openMonths.every(isString) ? openMonths : undefined;
  return { scrollTop: Math.max(TOP_SCROLL, scrollTop), focus: savedFocus, openMonths: savedMonths };
}

export function getOpenHistoryMonths(page: HTMLElement | null) {
  const months = page?.querySelectorAll<HTMLDetailsElement>(HISTORY_MONTH_SELECTOR);
  return Array.from(months ?? []).flatMap(({ open: isOpen, dataset: { historyMonth } }) =>
    isOpen && historyMonth ? [historyMonth] : []);
}

function focusedHistoryLink(page: HTMLElement): HistoryFocus | undefined {
  const { activeElement } = page.ownerDocument;
  if (!activeElement || !page.contains(activeElement) || !activeElement.matches(HISTORY_NOTE_LINK_SELECTOR)) return;
  const href = activeElement.getAttribute("href");
  if (!href?.startsWith(LINK_FRAGMENT_PREFIX)) return;
  const line = Number(activeElement.closest<HTMLElement>(HISTORY_ROW_SELECTOR)?.dataset.historyLine);
  try {
    const link = decodeURIComponent(href.slice(LINK_FRAGMENT_PREFIX.length));
    return { link, line: isFiniteNumber(line) ? line : undefined, title: activeElement.textContent ?? undefined };
  } catch {
    return undefined;
  }
}

export function captureHistoryPosition(container: HTMLElement, previous: HistoryPosition, isOpeningNote: boolean): HistoryPosition {
  const page = container.querySelector<HTMLElement>(HISTORY_PAGE_SELECTOR);
  if (!page) return previous;
  const focused = isOpeningNote ? undefined : focusedHistoryLink(page);
  return {
    scrollTop: container.scrollTop,
    focus: focused ?? previous.focus,
    openMonths: getOpenHistoryMonths(page),
  };
}

export function restoreHistoryMonths(page: HTMLElement | null, openMonths: string[]) {
  page?.querySelectorAll<HTMLDetailsElement>(HISTORY_MONTH_SELECTOR).forEach((month) => {
    const { historyMonth } = month.dataset;
    month.open = historyMonth !== undefined && openMonths.includes(historyMonth);
  });
}

export function findHistoryLink(page: HTMLElement | null, focus: HistoryFocus) {
  const { link, line, title } = focus;
  const href = `${LINK_FRAGMENT_PREFIX}${encodeURIComponent(link)}`;
  const anchors = page?.querySelectorAll<HTMLAnchorElement>(HISTORY_NOTE_LINK_SELECTOR);
  const matches = Array.from(anchors ?? []).filter((anchor) =>
    anchor.getAttribute("href") === href && (title === undefined || anchor.textContent === title));
  const original = line === undefined ? undefined : matches.find((anchor) =>
    anchor.closest<HTMLElement>(HISTORY_ROW_SELECTOR)?.dataset.historyLine === String(line));
  return original ?? (matches.length === 1 ? matches[0] : undefined);
}
