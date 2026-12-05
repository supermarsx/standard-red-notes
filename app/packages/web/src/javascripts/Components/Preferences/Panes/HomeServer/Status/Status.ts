export type Status =
  | { state: 'restarting'; action: 'starting' | 'stopping' | 'applying' }
  | { state: 'online'; url?: string }
  | { state: 'error'; details: string; restoringLocation?: boolean }
  | { state: 'offline' }
