import { Linking, Platform } from 'react-native'
import { readFile } from 'react-native-fs'
import { ReceivedSharedItemsHandler } from './ReceivedSharedItemsHandler'

jest.mock('@standardrednotes/snjs', () => ({ ReactNativeToWebEvent: { ReceivedFile: 'received-file' } }))
jest.mock('react-native', () => ({
  NativeModules: { ReceiveSharingIntent: { clearFileNames: jest.fn() } },
  AppState: { addEventListener: jest.fn() },
  Linking: { getInitialURL: jest.fn(), addEventListener: jest.fn() },
  Platform: { OS: 'android' },
}))
jest.mock('react-native-fs', () => ({ readFile: jest.fn() }))

it('forwards a missing Android filename and supplied extension to the web receiver', async () => {
  const postMessage = jest.fn()
  jest.mocked(readFile).mockResolvedValue('QQ==')
  const handler = new ReceivedSharedItemsHandler({ current: { postMessage } } as never)

  await handler.sendFileToWebView({
    contentUri: 'content://files/123',
    fileName: null,
    extension: '.pdf',
    mimeType: 'application/pdf',
  })

  expect(JSON.parse(postMessage.mock.calls[0][0]).messageData).toEqual({
    data: 'QQ==',
    extension: '.pdf',
    mimeType: 'application/pdf',
  })
})

it('uses only the final path segment when an iOS file has no supplied name', async () => {
  Reflect.set(Platform, 'OS', 'ios')
  jest.mocked(Linking.getInitialURL).mockResolvedValue(null)
  jest.mocked(readFile).mockResolvedValue('QQ==')
  const postMessage = jest.fn()
  const handler = new ReceivedSharedItemsHandler({ current: { postMessage } } as never)

  await handler.sendFileToWebView({ path: '/private/cache/Source%20name.pdf', mimeType: 'application/pdf' })

  expect(JSON.parse(postMessage.mock.calls[0][0]).messageData.name).toBe('Source name.pdf')
})
