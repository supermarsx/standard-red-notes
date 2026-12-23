import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { EditorRoomContext } from '../../EditorControlsContext'
import { PresenceRegistry } from '../../Collaboration/PresenceRegistry'
import { CollaborationStatusRegistry } from '../../Collaboration/CollaborationStatusRegistry'
import { MermaidCollaboration } from './MermaidCollaboration'

it('shows live status without a cursor and switches rooms without leaking attendance', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  const root = createRoot(container)
  const show = (room?: string) =>
    act(() =>
      root.render(
        <EditorRoomContext.Provider value={room}>
          <MermaidCollaboration />
        </EditorRoomContext.Provider>,
      ),
    )
  try {
    CollaborationStatusRegistry.setStatus('diagram-one', { kind: 'active' })
    show('diagram-one')
    expect(container.textContent).toContain('Encrypted collaboration active')
    act(() => PresenceRegistry.setPeers('diagram-one', [{ clientId: 5, name: 'Taylor', color: '#123456' }]))
    expect(container.textContent).toContain('Taylor')
    CollaborationStatusRegistry.setStatus('diagram-two', { kind: 'preparing' })
    show('diagram-two')
    expect(container.querySelector('[data-mermaid-collaboration="preparing"]')).toBeTruthy()
    expect(container.textContent).not.toContain('Taylor')
    show()
    expect(container.textContent).toBe('')
  } finally {
    act(() => root.unmount())
    PresenceRegistry.clearRoom('diagram-one')
    CollaborationStatusRegistry.clearRoom('diagram-one')
    CollaborationStatusRegistry.clearRoom('diagram-two')
  }
})
