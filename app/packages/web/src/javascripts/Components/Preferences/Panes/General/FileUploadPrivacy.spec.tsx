/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { getStripImageMetadataEnabled, setStripImageMetadataEnabled } from '@/Utils/StripImageMetadataSetting'
import FileUploadPrivacy from './FileUploadPrivacy'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the metadata control and explains the fallback without changing the saved choice', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const savedChoice = getStripImageMetadataEnabled()
  setStripImageMetadataEnabled(true)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    act(() => root.render(<FileUploadPrivacy />))
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    const label = checkbox.closest('label')
    expect(checkbox.checked).toBe(true)
    expect(label?.textContent).toBe('Strip image metadata on upload')
    expect(container.textContent).toContain('If processing fails, the original is uploaded with its metadata.')

    act(() => checkbox.click())
    expect(getStripImageMetadataEnabled()).toBe(false)

    await act(() => changeLanguage('ja'))
    expect(container.querySelector('input[type="checkbox"]')).toBe(checkbox)
    expect(label?.textContent).toBe('アップロード時に画像のメタデータを削除')
    expect(container.textContent).toContain('処理に失敗した場合は、元の画像がメタデータ付きでアップロードされます。')
    expect(checkbox.checked).toBe(false)
    expect(getStripImageMetadataEnabled()).toBe(false)

    await act(() => changeLanguage('ar'))
    expect(container.textContent).toContain('إذا تعذّرت المعالجة، تُرفع الصورة الأصلية مع بياناتها الوصفية.')
    expect(checkbox.checked).toBe(false)
  } finally {
    act(() => root.unmount())
    container.remove()
    setStripImageMetadataEnabled(savedChoice)
    await changeLanguage('en-US')
  }
})
