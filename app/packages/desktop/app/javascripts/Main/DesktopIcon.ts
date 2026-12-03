import { nativeTheme } from 'electron'
import path from 'path'

type DesktopIconSize = 256 | 512

export function desktopIconPath(size: DesktopIconSize): string {
  const variant = nativeTheme.shouldUseDarkColors ? '-dark' : ''
  return path.join(__dirname, 'icon', `Icon-${size}x${size}${variant}.png`)
}

export function watchDesktopIcon(size: DesktopIconSize, apply: (icon: string) => void): () => void {
  let current = desktopIconPath(size)
  const update = () => {
    const icon = desktopIconPath(size)
    if (icon !== current) {
      current = icon
      apply(icon)
    }
  }
  nativeTheme.on('updated', update)
  return () => nativeTheme.removeListener('updated', update)
}
