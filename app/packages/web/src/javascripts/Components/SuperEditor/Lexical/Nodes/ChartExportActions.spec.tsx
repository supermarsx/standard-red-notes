/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ChartExportActions } from './ChartExportActions'
import { chartPng, chartSurface, chartSvg } from './chartExport'

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

function drawing(content: string) {
  const host = document.createElement('div')
  host.innerHTML = '<svg viewBox="-10 0 120 60">' + content + '</svg>'
  return host.querySelector('svg')!
}

describe('chart export', () => {
  it('keeps local paint and labels without exporting CSS, HTML, or filter resources', async () => {
    const svg = drawing(
      '<style>@import "https://example.org";</style><defs><filter><feImage href="https://example.org"/></filter><linearGradient id="a"><stop offset="0" stop-color="red"/></linearGradient></defs><rect fill="url(#a)"/><foreignObject width="40" height="20"><div><span>Start &amp; go</span></div></foreignObject>',
    )
    const before = svg.outerHTML
    const { blob, width, height } = chartSvg(svg)
    expect([width, height, blob.type]).toEqual([120, 60, 'image/svg+xml'])
    const reader = new FileReader()
    const xml = await new Promise<string>((resolve) => {
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(blob)
    })
    expect(xml).toContain('Start &amp; go')
    expect(xml).toContain('#a')
    expect(xml).not.toMatch(/foreignObject|<style|example.org|<filter/)
    expect(svg.outerHTML).toBe(before)
  })
  it.each([
    '<script>alert(1)</script>',
    '<image href="https://example.org"/>',
    '<use href="data:text/html,test"/>',
    '<rect onclick="run()"/>',
    '<rect fill="url(//example.org)"/>',
    '<foreignObject><div><img src="x"/></div></foreignObject>',
    '<animate attributeName="href"/>',
  ])('rejects unsafe markup %s', (content) => {
    expect(() => chartSvg(drawing(content))).toThrow()
  })
  it('ignores nested SVGs but refuses ambiguous charts', () => {
    const host = document.createElement('figure')
    const svg = drawing('<svg/>')
    host.append(svg)
    expect(chartSurface(host)).toBe(svg)
    host.append(document.createElement('canvas'))
    expect(chartSurface(host)).toBeNull()
  })
  it('rejects tainted canvas and failed encodes', async () => {
    const canvas = document.createElement('canvas')
    canvas.toBlob = () => {
      throw new DOMException('tainted', 'SecurityError')
    }
    await expect(chartPng(canvas)).rejects.toThrow('tainted')
    canvas.toBlob = (callback) => callback(null)
    await expect(chartPng(canvas)).rejects.toThrow()
  })
})

describe('ChartExportActions', () => {
  let container: HTMLElement
  let root: Root
  let host: HTMLElement
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  const original = env.IS_REACT_ACT_ENVIRONMENT
  const reset: Array<() => void> = []
  function replace(obj: object, key: string, value: unknown) {
    const descriptor = Object.getOwnPropertyDescriptor(obj, key)
    Object.defineProperty(obj, key, { value, configurable: true })
    reset.push(() => {
      if (descriptor) {
        Object.defineProperty(obj, key, descriptor)
      } else {
        Reflect.deleteProperty(obj, key)
      }
    })
  }
  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find((b) => b.textContent === label)!
  const render = async () =>
    act(async () => {
      root.render(<ChartExportActions target={() => host} filename="sales/2026" />)
    })
  const png = new Blob(['png'], { type: 'image/png' })
  const canvas = () => {
    const element = document.createElement('canvas')
    element.toBlob = jest.fn((callback) => callback(png))
    return element
  }
  beforeEach(() => {
    env.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    root = createRoot(container)
    host = document.createElement('figure')
  })
  afterEach(() => {
    act(() => root.unmount())
    reset
      .splice(0)
      .reverse()
      .forEach((fn) => fn())
    env.IS_REACT_ACT_ENVIRONMENT = original
    jest.restoreAllMocks()
    jest.useRealTimers()
  })
  it('keeps export commands in the ribbon and targets only the active Mermaid preview', async () => {
    host.append(drawing('<path d="M1 1L4 4"/>'))
    await act(async () => {
      root.render(<ChartExportActions mermaid target={() => host} filename="mermaid" />)
    })
    expect(container.querySelectorAll('.super-toolbar-group > .super-ribbon-commands button')).toHaveLength(3)
    expect(button('Download SVG').disabled).toBe(true)
    const preview = document.createElement('div')
    preview.dataset.mermaidSvgHost = 'true'
    preview.append(drawing('<rect width="8" height="8"/>'))
    await act(async () => {
      host.append(preview)
    })
    expect(button('Download SVG').disabled).toBe(false)
    await act(async () => {
      preview.remove()
    })
    expect(button('Download SVG').disabled).toBe(true)
  })

  it('waits for a renderer, then downloads the current canvas and releases its URL', async () => {
    jest.useFakeTimers()
    replace(globalThis, 'ClipboardItem', undefined)
    const revoke = jest.fn()
    const create = jest.fn(() => 'blob:chart')
    replace(URL, 'createObjectURL', create)
    replace(URL, 'revokeObjectURL', revoke)
    let name = ''
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      name = this.download
    })
    await render()
    expect(button('Download PNG').disabled).toBe(true)
    const stale = canvas()
    await act(async () => {
      host.append(stale)
    })
    expect(button('Download PNG').disabled).toBe(false)
    expect(button('Copy PNG').disabled).toBe(true)
    expect(button('Download SVG')).toBeUndefined()
    host = document.createElement('figure')
    host.append(canvas())
    await act(async () => button('Download PNG').click())
    expect(stale.toBlob).not.toHaveBeenCalled()
    expect(create).toHaveBeenCalledWith(png)
    expect(name).toBe('sales_2026.png')
    jest.runOnlyPendingTimers()
    expect(revoke).toHaveBeenCalledWith('blob:chart')
  })
  it('rasterizes the full SVG viewBox at bounded resolution and releases the image URL', async () => {
    const revoke = jest.fn()
    replace(URL, 'createObjectURL', () => 'blob:svg')
    replace(URL, 'revokeObjectURL', revoke)
    const image = document.createElement('img')
    replace(
      globalThis,
      'Image',
      jest.fn(() => image),
    )
    const drawImage = jest.fn()
    replace(HTMLCanvasElement.prototype, 'getContext', () => ({ drawImage }))
    replace(HTMLCanvasElement.prototype, 'toBlob', (callback: BlobCallback) => callback(png))
    const svg = drawing('<rect width="100" height="100"/>')
    svg.setAttribute('viewBox', '0 0 8192 2048')
    const result = chartPng(svg)
    image.dispatchEvent(new Event('load'))
    await expect(result).resolves.toBe(png)
    expect(drawImage).toHaveBeenCalledWith(image, 0, 0, 4096, 1024)
    expect(revoke).toHaveBeenCalledWith('blob:svg')
  })
  it('copies a PNG and announces permission errors', async () => {
    const write = jest.fn().mockResolvedValue(undefined)
    replace(
      globalThis,
      'ClipboardItem',
      class {
        constructor(public data: Record<string, Promise<Blob>>) {}
      },
    )
    replace(navigator, 'clipboard', { write })
    host.append(canvas())
    await render()
    await act(async () => button('Copy PNG').click())
    await expect(write.mock.calls[0][0][0].data['image/png']).resolves.toBe(png)
    expect(container.querySelector('[role=status]')?.textContent).toBe('Copied')
    write.mockRejectedValueOnce(new Error('denied'))
    await act(async () => button('Copy PNG').click())
    expect(container.querySelector('[role=alert]')?.textContent).toContain('Failed to copy')
    expect(container.querySelector('[role=status]')).toBeNull()
    expect(button('Copy PNG').disabled).toBe(false)
  })
  it('reports an unsafe SVG without starting a download', async () => {
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click')
    host.append(drawing('<use href="https://example.org"/>'))
    await render()
    await act(async () => button('Download SVG').click())
    expect(container.querySelector('[role=alert]')?.textContent).toContain('Export failed')
    expect(click).not.toHaveBeenCalled()
  })
})
