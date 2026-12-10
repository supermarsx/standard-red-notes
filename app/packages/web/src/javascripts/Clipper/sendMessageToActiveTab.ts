import { tabs } from 'webextension-polyfill'
import { RuntimeMessage, RuntimeMessageReturnTypes } from './message'

export default async function sendMessageToActiveTab<T extends RuntimeMessage>(
  message: T,
): Promise<RuntimeMessageReturnTypes[T['type']] | undefined> {
  const [activeTab] = await tabs.query({ active: true, currentWindow: true, windowType: 'normal' })

  if (activeTab?.id == null) {
    throw new Error('No active browser tab is available')
  }

  return await tabs.sendMessage(activeTab.id, message)
}
