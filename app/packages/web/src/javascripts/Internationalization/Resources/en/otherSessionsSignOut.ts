const otherSessionsSignOut = {
  otherSessionsTitle: 'End all other sessions?',
  otherSessionsHelp:
    'This action signs out your other sessions and removes your data from those devices when they next connect to the internet. You can sign back in on those devices at any time.',
  otherSessionsEnding: 'Ending sessions…',
  otherSessionsEnd: 'End sessions',
  otherSessionsSuccess: 'You have successfully ended your other sessions.',
  otherSessionsEmpty: 'There were no other active sessions to end.',
  otherSessionsNoneEnded:
    'No other sessions were ended. Sessions that could not be ended: {{failed, number}} of {{requested, number}}. Please try again.',
  otherSessionsPartial:
    'Other sessions ended: {{revoked, number}} of {{requested, number}}. Sessions that could not be ended: {{failed, number}}. Please try again.',
  otherSessionsFailed: 'Other sessions could not be ended. Please try again.',
  otherSessionsFailedDetail: 'Other sessions could not be ended: {{detail}}',
  otherSessionsUnreachable: 'Could not contact the server. Please try again.',
  otherSessionsSignInRequired: 'Sign in again before ending your other sessions.',
  otherSessionsDevices: 'Other devices',
  otherSessionsLaunchHelp: 'Sign out of all sessions except this one.',
  otherSessionsLaunch: 'Sign out other sessions',
  otherSessionsWorkspace: 'This workspace',
  otherSessionsWorkspaceHelp: 'Remove all data related to the current workspace from the app.',
}

export default otherSessionsSignOut
