import i18n from '@/Internationalization/i18n'
import {
  createJsSandboxStarter,
  createWebSandboxStarter,
  serializeSandboxDocument,
  type SandboxMode,
} from './SandboxDocument'

export function initializeSandboxNoteText(mode: SandboxMode): string {
  const createStarter = mode === 'js' ? createJsSandboxStarter : createWebSandboxStarter
  const t = i18n.isInitialized ? i18n.getFixedT(i18n.resolvedLanguage ?? i18n.language, 'notes') : undefined
  return serializeSandboxDocument(createStarter(t ? (key) => t(key) : undefined))
}
