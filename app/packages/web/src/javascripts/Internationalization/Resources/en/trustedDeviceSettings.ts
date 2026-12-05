const trustedDeviceSettings = {
  trustedDevicesTitle: 'Trusted devices',
  trustedDevicesHelp:
    'Until trust expires, this browser can skip the authenticator prompt when signing in. Your account password is still required to sign in and unlock encrypted data.',
  trustedDevicesExpiryHelp:
    'Revoking trust requires two-factor authentication at the next sign-in from that device. Trust also expires after the period set by your server.',
  trustedDeviceCurrent: 'This device',
  trustedDeviceCurrentTrusted: 'This device is trusted. It can skip the authenticator prompt until trust expires.',
  trustedDeviceCurrentHelp: 'Trust this browser so it can skip the authenticator prompt on future sign-ins.',
  trustedDeviceTrust: 'Trust this device',
  trustedDevicesList: 'Your trusted devices',
  trustedDevicesEmpty: 'You have no trusted devices.',
  trustedDevicesLoadFailed: 'Could not load your trusted devices.',
  trustedDeviceDates: 'Trusted: {{trusted}} · Last used: {{lastUsed}} · Expires: {{expires}}',
  trustedDeviceRevokePrompt:
    'Revoke trust for this device? It will need to complete two-factor authentication the next time it signs in.',
  trustedDeviceRevokeTitle: 'Revoke trusted device',
  trustedDeviceRevokeFailed: 'Could not revoke trust for this device.',
  trustedDeviceCreateFailed: 'Could not trust this device.',
  trustedDeviceCreated: 'This device is now trusted for two-factor sign-in.',
  signInApprovalBrowserOnOs: '{{browser}} on {{os}}',
  signInApprovalUnknownBrowser: 'Unknown browser',
  signInApprovalUnknownIp: 'unknown IP',
  signInApprovalsTitle: 'Pending sign-in approvals',
  signInApprovalsHelp:
    'Review sign-in requests from devices you do not already trust. Approve only sign-ins you recognize. Approval lets that device pass the two-factor step. Requests expire shortly.',
  signInApprovalsEmpty: 'No pending sign-in requests.',
  signInApprovalDetails: '{{ip}} · Requested: {{date}}',
  signInApprovalDeny: 'Deny',
  signInApprovalFailed: 'Could not respond to the sign-in request.',
  signInApprovalApproved: 'Sign-in approved. The other device can now finish signing in.',
  signInApprovalDenied: 'Sign-in denied. The other device was blocked.',
  signInApprovalNoticeTitle: 'New sign-in awaiting your approval',
  signInApprovalNotice: '{{device}} ({{ip}}) is trying to sign in to your account and is waiting for your approval.',
  signInApprovalReview: 'Review',
}

export default trustedDeviceSettings
