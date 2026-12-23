import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { describeSession } from '../../../NoteView/collaborators'
import { EditorRoomContext } from '../../EditorControlsContext'
import { useCollaborationStatus } from '../../Collaboration/useCollaborationStatus'
import { usePresence } from '../../Collaboration/usePresence'

export function MermaidCollaboration() {
  const room = useContext(EditorRoomContext)
  return room ? <RoomStatus key={room} room={room} /> : null
}

function RoomStatus({ room }: { room: string }) {
  const { t } = useTranslation('sharing')
  const state = useCollaborationStatus(room)
  const { peers } = usePresence(room)
  if (!state) {
    return null
  }
  const session = describeSession(state, 'visible', t)
  const live = state.status.kind === 'active'
  return (
    <div
      data-mermaid-collaboration={state.status.kind}
      className="text-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs"
    >
      <span className="flex items-center gap-1" title={session.detail}>
        <span aria-hidden className={'h-2 w-2 shrink-0 rounded-full ' + (live ? 'bg-success' : 'bg-passive-1')} />
        {session.heading}
      </span>
      {live && peers.length > 0 && (
        <span className="text-passive-1 max-w-56 truncate" dir="auto">
          {t('collabSessionAttending', {
            count: peers.length,
            names: peers
              .slice(0, 3)
              .map((peer) => peer.name)
              .join(', '),
          })}
        </span>
      )}
    </div>
  )
}
