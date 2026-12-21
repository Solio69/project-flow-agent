import { EMPTY_STRING } from "../../../shared/lib";
import { CSS_FUNCTION_END, CSS_PIXEL, CSS_TRANSLATE_Y_START, REORDER_OVERLAP } from "./vertical-reorder.constants";

export function translateVertically(offset: number) {
  return offset ? `${CSS_TRANSLATE_Y_START}${offset}${CSS_PIXEL}${CSS_FUNCTION_END}` : EMPTY_STRING;
}

export function insertionSlot(bounds: readonly DOMRect[], from: number, offset: number) {
  const source = bounds[from];
  const step = offset > 0 ? 1 : -1;
  let slot = from;
  for (let index = from + step; index >= 0 && index < bounds.length; index += step) {
    const next = bounds[index];
    const threshold = next.height * REORDER_OVERLAP;
    const crossed = step > 0
      ? source.bottom + offset > next.top + threshold
      : source.top + offset < next.bottom - threshold;
    if (!crossed) break;
    slot = index;
  }
  return slot;
}
