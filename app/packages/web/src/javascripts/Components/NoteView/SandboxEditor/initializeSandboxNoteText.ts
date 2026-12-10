import i18n from '@/Internationalization/i18n'
import {
  createJsSandboxStarter,
  createWebSandboxStarter,
  serializeSandboxDocument,
  type SandboxMode,
  type SandboxStarterText,
} from './SandboxDocument'

export function initializeSandboxNoteText(mode: SandboxMode): string {
  const locale = i18n.isInitialized ? (i18n.resolvedLanguage ?? i18n.language) : undefined
  const t = locale ? i18n.getFixedT(locale, 'notes') : undefined
  const text: SandboxStarterText | undefined = t ? (key) => t(key) : undefined
  return serializeSandboxDocument(mode === 'js' ? createJsSandboxStarter(text) : createWebSandboxStarter(text, locale))
}
