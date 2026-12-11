export type Status =
  | { state: 'restarting'; action: 'starting' | 'stopping' | 'applying' | 'choosingLocation' }
  | { state: 'online'; url?: string }
  | { state: 'error'; details: string; operation?: 'location'; restartingAfterLocationChange?: boolean }
  | { state: 'offline' }
