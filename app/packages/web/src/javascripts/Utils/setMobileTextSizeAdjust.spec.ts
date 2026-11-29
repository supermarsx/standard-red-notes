import { setMobileTextSizeAdjust } from './setMobileTextSizeAdjust'

const previousCSS = Object.getOwnPropertyDescriptor(globalThis, 'CSS')

afterEach(() => {
  if (previousCSS) {
    Object.defineProperty(globalThis, 'CSS', previousCSS)
  } else {
    Reflect.deleteProperty(globalThis, 'CSS')
  }
})

it.each([
  ['standard', ['text-size-adjust', '-webkit-text-size-adjust'], 'text-size-adjust'],
  ['vendor only', ['-webkit-text-size-adjust'], '-webkit-text-size-adjust'],
  ['unsupported', [], undefined],
] as const)('applies the root and PDF settings supported by a %s browser', (_name, supported, property) => {
  const supports = (candidate: string) => supported.some((value) => value === candidate)
  Object.defineProperty(globalThis, 'CSS', { configurable: true, value: { supports } })
  const setProperty = jest.fn()
  const element = { style: { setProperty } } as unknown as HTMLElement
  setMobileTextSizeAdjust(element, '100%')
  setMobileTextSizeAdjust(element, 'none')
  if (property) {
    expect(setProperty.mock.calls).toEqual([
      [property, '100%'],
      [property, 'none'],
    ])
  } else {
    expect(setProperty).not.toHaveBeenCalled()
  }
})
