const serverAccessKey = {
  serverAccessKeyTitle: 'Server Access Key',
  serverAccessKeyHelp:
    'Some self-hosted servers require a shared <strong>server access key</strong> before responding. If your server operator gave you one, enter it here to connect from this device.',
  serverAccessKeyPrivacy:
    'This key controls access to the server instance. It is not your account password and does not provide end-to-end security. Notes remain end-to-end encrypted. The key stays on this device and is sent in a request header.',
  serverAccessKeyForDevice: 'Key for this device',
  serverAccessKeyPlaceholder: 'Enter the server access key',
  serverAccessKeyConfigured: 'A server access key is configured on this device and is sent with each request.',
  serverAccessKeyUnconfigured:
    'No server access key is configured. Leave this blank if your server does not require one.',
  serverAccessKeySaved: 'Server access key saved on this device. New requests will include it.',
  serverAccessKeyCleared: 'Server access key cleared on this device.',
}

export default serverAccessKey
