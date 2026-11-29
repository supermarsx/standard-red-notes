/** Keep mobile text aligned after rotation on engines that implement text inflation. */
export function setMobileTextSizeAdjust(element: HTMLElement, value: '100%' | 'none'): void {
  for (const property of ['text-size-adjust', '-webkit-text-size-adjust']) {
    if (globalThis.CSS?.supports?.(property, value)) {
      element.style.setProperty(property, value)
      return
    }
  }
}
