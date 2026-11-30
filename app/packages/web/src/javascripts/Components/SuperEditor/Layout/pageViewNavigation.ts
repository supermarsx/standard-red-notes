export const SCROLL_DOCUMENT_TARGET_EVENT = 'srn:scroll-document-target'

/** Let the paginated reading view reveal the page containing an editor target. */
export function scrollDocumentTarget(target: HTMLElement, options: ScrollIntoViewOptions) {
  const event = new CustomEvent(SCROLL_DOCUMENT_TARGET_EVENT, { bubbles: true, cancelable: true, detail: target })
  if (target.dispatchEvent(event)) {
    target.scrollIntoView?.(options)
  }
}
