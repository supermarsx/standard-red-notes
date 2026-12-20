/* eslint-disable @typescript-eslint/no-explicit-any */

import { ApplicationEvent, ReactNativeToWebEvent } from '@standardrednotes/snjs'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AppState,
  Button,
  Dimensions,
  DimensionsPayload,
  Keyboard,
  KeyboardEvent,
  Platform,
  Text,
  View,
} from 'react-native'
import { MainBundlePath } from 'react-native-fs'
import VersionInfo from 'react-native-version-info'
import { WebView, WebViewMessageEvent } from 'react-native-webview'
import { OnShouldStartLoadWithRequest, WebViewNativeConfig } from 'react-native-webview/lib/WebViewTypes'
import { AndroidBackHandlerService } from './AndroidBackHandlerService'
import { AppStateObserverService } from './AppStateObserverService'
import { ColorSchemeObserverService } from './ColorSchemeObserverService'
import CustomAndroidWebView from './CustomAndroidWebView'
import { MobileDevice, MobileDeviceEvent } from './Lib/MobileDevice'
import {
  createMobileDeviceBridgeMethodSource,
  decideMobileNavigation,
  isTrustedMobileAppDocumentUrl,
  MobileDeviceBridgeMethod,
  parseMobileBridgeRequest,
  trustedMobileAppDocumentGuardSource,
} from './Lib/MobileWebViewSecurity'
import { IsDev } from './Lib/Utils'
import { getNativeAlertLanguage } from './Lib/nativeAlertCopy'
import { ReceivedSharedItemsHandler } from './ReceivedSharedItemsHandler'
import { ReviewService } from './ReviewService'
import { WebViewLoadError } from './WebViewLoadError'
import notifee, { EventType } from '@notifee/react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

const LoggingEnabled = IsDev

export const MobileWebAppContainer = () => {
  const [identifier, setIdentifier] = useState(Math.random())

  const destroyAndReload = useCallback(() => {
    setIdentifier(Math.random())
  }, [])

  return <MobileWebAppContents key={`${identifier}`} destroyAndReload={destroyAndReload} />
}

const MobileWebAppContents = ({ destroyAndReload }: { destroyAndReload: () => void }) => {
  const webViewRef = useRef<WebView>(null)

  const sourceUri = (Platform.OS === 'android' ? 'file:///android_asset/' : '') + 'Web.bundle/src/index.html'
  const trustedAppDocumentUri = Platform.OS === 'ios' ? `file://${MainBundlePath}/Web.bundle/src/index.html` : sourceUri
  const stateService = useMemo(() => new AppStateObserverService(), [])
  const androidBackHandlerService = useMemo(() => new AndroidBackHandlerService(), [])
  const colorSchemeService = useMemo(() => new ColorSchemeObserverService(), [])
  const device = useMemo(
    () => new MobileDevice(stateService, androidBackHandlerService, colorSchemeService),
    [androidBackHandlerService, colorSchemeService, stateService],
  )
  const _reviewService = useRef(new ReviewService(device))
  const [nativeAlertCopy, setNativeAlertCopy] = useState(() => device.getAlertCopy())

  useEffect(() => {
    let active = true
    void device.interfaceLanguageReady.then(() => {
      if (active) {
        setNativeAlertCopy(device.getAlertCopy())
      }
    })
    return () => {
      active = false
    }
  }, [device])

  const [showAndroidWebviewUpdatePrompt, setShowAndroidWebviewUpdatePrompt] = useState(false)
  const [didLoadEnd, setDidLoadEnd] = useState(false)

  const insets = useSafeAreaInsets()

  const screenHeight = Dimensions.get('screen').height
  const androidVersion = Platform.OS === 'android' ? Platform.Version : 0
  const useFlexLayout = Platform.OS === 'ios' || androidVersion < 35
  const [webViewContainerHeight, setWebViewContainerHeight] = useState(screenHeight)

  const applyDynamicTypeFontScale = useCallback((fontScale?: number) => {
    if (Platform.OS !== 'ios') {
      return
    }

    const scale = fontScale ?? Dimensions.get('window').fontScale
    webViewRef.current?.injectJavaScript(`
      document.documentElement.style.fontSize = 'calc(1rem * ${scale})';
      true;
    `)
  }, [])

  useEffect(() => {
    const removeStateServiceListener = stateService.addEventObserver((event: ReactNativeToWebEvent) => {
      webViewRef.current?.postMessage(JSON.stringify({ reactNativeEvent: event, messageType: 'event' }))
    })

    const removeBackHandlerServiceListener = androidBackHandlerService.addEventObserver(
      (event: ReactNativeToWebEvent) => {
        webViewRef.current?.postMessage(JSON.stringify({ reactNativeEvent: event, messageType: 'event' }))
      },
    )

    const removeColorSchemeServiceListener = colorSchemeService.addEventObserver((event: ReactNativeToWebEvent) => {
      webViewRef.current?.postMessage(JSON.stringify({ reactNativeEvent: event, messageType: 'event' }))
    })

    const keyboardWillShowListener = Keyboard.addListener('keyboardWillShow', () => {
      device.reloadStatusBarStyle(false)
      webViewRef.current?.postMessage(
        JSON.stringify({
          reactNativeEvent: ReactNativeToWebEvent.KeyboardWillShow,
          messageType: 'event',
        }),
      )
    })

    const keyboardWillHideListener = Keyboard.addListener('keyboardWillHide', () => {
      device.reloadStatusBarStyle(false)
      webViewRef.current?.postMessage(
        JSON.stringify({
          reactNativeEvent: ReactNativeToWebEvent.KeyboardWillHide,
          messageType: 'event',
        }),
      )
    })

    const fireKeyboardSizeChangeEvent = (e: KeyboardEvent) => {
      webViewRef.current?.postMessage(
        JSON.stringify({
          reactNativeEvent: ReactNativeToWebEvent.KeyboardSizeChanged,
          messageType: 'event',
          messageData: {
            height: e.endCoordinates.height,
            contentHeight: e.endCoordinates.screenY,
            isFloatingKeyboard: Math.floor(e.endCoordinates.width) !== Math.floor(Dimensions.get('window').width),
          },
        }),
      )
    }

    const keyboardDidShowListener = Keyboard.addListener('keyboardDidShow', (e) => {
      // iOS handles this using the `willChangeFrame` event instead
      if (Platform.OS === 'android') {
        setWebViewContainerHeight(e.endCoordinates.screenY)
        if (insets.bottom > 0) {
          fireKeyboardSizeChangeEvent(e)
          webViewRef.current?.postMessage(
            JSON.stringify({
              reactNativeEvent: ReactNativeToWebEvent.KeyboardDidShow,
              messageType: 'event',
            }),
          )
        }
      }
      device.reloadStatusBarStyle(false)
    })

    const keyboardDidHideListener = Keyboard.addListener('keyboardDidHide', () => {
      // iOS handles this using the `willChangeFrame` event instead
      if (Platform.OS === 'android') {
        setWebViewContainerHeight(screenHeight)
        if (insets.bottom > 0) {
          webViewRef.current?.postMessage(
            JSON.stringify({
              reactNativeEvent: ReactNativeToWebEvent.KeyboardDidHide,
              messageType: 'event',
            }),
          )
        }
      }
      device.reloadStatusBarStyle(false)
    })

    const keyboardWillChangeFrame = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      fireKeyboardSizeChangeEvent(e)
    })

    return () => {
      removeStateServiceListener()
      removeBackHandlerServiceListener()
      removeColorSchemeServiceListener()
      keyboardWillShowListener.remove()
      keyboardWillHideListener.remove()
      keyboardDidShowListener.remove()
      keyboardDidHideListener.remove()
      keyboardWillChangeFrame.remove()
    }
  }, [webViewRef, stateService, device, androidBackHandlerService, colorSchemeService, insets.bottom, screenHeight])

  useEffect(() => {
    if (Platform.OS !== 'ios') {
      return
    }

    const dimensionsListener = Dimensions.addEventListener('change', ({ window }: DimensionsPayload) => {
      applyDynamicTypeFontScale(window?.fontScale)
    })

    const appStateListener = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        applyDynamicTypeFontScale()
      }
    })

    return () => {
      dimensionsListener.remove()
      appStateListener.remove()
    }
  }, [applyDynamicTypeFontScale])

  useEffect(() => {
    return notifee.onForegroundEvent(({ type, detail }) => {
      if (type !== EventType.ACTION_PRESS) {
        return
      }

      const { notification, pressAction } = detail

      if (!notification || !pressAction) {
        return
      }

      if (pressAction.id !== 'open-file') {
        return
      }

      webViewRef.current?.postMessage(
        JSON.stringify({
          reactNativeEvent: ReactNativeToWebEvent.OpenFilePreview,
          messageType: 'event',
          messageData: {
            id: notification.id,
          },
        }),
      )
    })
  }, [])

  useEffect(() => {
    const observer = device.addMobileDeviceEventReceiver((event) => {
      if (event === MobileDeviceEvent.RequestsWebViewReload) {
        destroyAndReload()
      }
    })

    return () => {
      observer()
    }
  }, [device, destroyAndReload])

  const baselineFunctions: Record<string, any> = {
    isDeviceDestroyed: `(){
      return false
    }`,
  }

  let stringFunctions = ''
  for (const [key, value] of Object.entries(baselineFunctions)) {
    stringFunctions += `${key}${value}`
  }

  stringFunctions += createMobileDeviceBridgeMethodSource()

  const WebProcessDeviceInterface = `
  class WebProcessDeviceInterface {
    constructor(messageSender) {
      this.appVersion = '${VersionInfo.appVersion} (${VersionInfo.buildVersion})'
      this.environment = 3
      this.platform = ${device.platform}
      this.databases = []
      this.messageSender = messageSender
    }

    askReactNativeToInvokeInterfaceMethod(functionName, args) {
      return this.messageSender.askReactNativeToInvokeInterfaceMethod(functionName, args)
    }

    ${stringFunctions}
  }
  `

  const WebProcessMessageSender = `
  class WebProcessMessageSender {
    constructor() {
      this.pendingMessages = []
    }

    handleReplyFromReactNative( messageId, returnValue) {
      const pendingMessage = this.pendingMessages.find((m) => m.messageId === messageId)
      if (!pendingMessage) {
        return
      }
      pendingMessage.resolve(returnValue)
      this.pendingMessages.splice(this.pendingMessages.indexOf(pendingMessage), 1)
    }

    askReactNativeToInvokeInterfaceMethod(functionName, args) {
      const messageId = Math.random()
      window.ReactNativeWebView.postMessage(JSON.stringify({ functionName: functionName, args: args, messageId }))

      return new Promise((resolve) => {
        this.pendingMessages.push({
          messageId,
          resolve,
        })
      })
    }
  }
  `

  const injectedJS = `
  (() => {
  if (!(${trustedMobileAppDocumentGuardSource(trustedAppDocumentUri)})) {
    return;
  }

  console.log = (...args) => {
    window.reactNativeDevice?.consoleLog(...args);
  }

  console.error = (...args) => {
    window.reactNativeDevice?.consoleLog(...args);
  }

  ${WebProcessDeviceInterface}
  ${WebProcessMessageSender}

  const messageSender = new WebProcessMessageSender();
  window.reactNativeDevice = new WebProcessDeviceInterface(messageSender);

  const handleMessageFromReactNative = (event) => {
    const message = event.data

    try {
      const parsed = JSON.parse(message)
      const { messageId, returnValue, messageType } = parsed

      if (messageType === 'reply') {
        messageSender.handleReplyFromReactNative(messageId, returnValue)
      }

    } catch {
      console.log('Error parsing message from React Native')
    }
  }

  window.addEventListener('message', handleMessageFromReactNative)
  document.addEventListener('message', handleMessageFromReactNative)

  })();
  true;
    `

  const onMessage = (event: WebViewMessageEvent) => {
    if (!isTrustedMobileAppDocumentUrl(event.nativeEvent.url, sourceUri, trustedAppDocumentUri)) {
      return
    }

    const message = event.nativeEvent.data
    if (message === 'appLoadError' && Platform.OS === 'android') {
      setShowAndroidWebviewUpdatePrompt(true)
      return
    }
    if (message === 'appLoaded') {
      setDidLoadEnd(true)
      applyDynamicTypeFontScale()
      return
    }
    try {
      const data = JSON.parse(message)
      if (data?.messageType === 'interfaceLanguage') {
        device.setInterfaceLanguage(data.locale)
        setNativeAlertCopy(device.getAlertCopy())
        return
      }

      const functionData = parseMobileBridgeRequest(data)
      if (!functionData) {
        return
      }

      void onFunctionMessage(functionData.functionName, functionData.messageId, functionData.args)
    } catch {
      if (LoggingEnabled) {
        // eslint-disable-next-line no-console
        console.log('Could not parse native bridge message')
      }
    }
  }

  const onFunctionMessage = async (
    functionName: MobileDeviceBridgeMethod,
    messageId: string | number,
    args: unknown[],
  ) => {
    const method = device[functionName] as (...methodArgs: unknown[]) => unknown
    const returnValue = await method.apply(device, args)
    if (LoggingEnabled && functionName !== 'consoleLog') {
      // eslint-disable-next-line no-console
      console.log(`Native device function ${functionName} called`)
    }
    webViewRef.current?.postMessage(JSON.stringify({ messageId, returnValue, messageType: 'reply' }))
  }

  const onShouldStartLoadWithRequest: OnShouldStartLoadWithRequest = (request) => {
    const decision = decideMobileNavigation(request, sourceUri, trustedAppDocumentUri)
    if (decision === 'open-external') {
      device.openUrl(request.url)
      return false
    }

    return decision === 'allow'
  }

  const requireInlineMediaPlaybackForMomentsFeature = true
  const requireMediaUserInteractionForMomentsFeature = false

  const receivedSharedItemsHandler = useRef(new ReceivedSharedItemsHandler(webViewRef))
  useEffect(() => {
    const receivedSharedItemsHandlerInstance = receivedSharedItemsHandler.current
    return () => {
      receivedSharedItemsHandlerInstance.deinit()
    }
  }, [])

  useEffect(() => {
    return device.addApplicationEventReceiver((event) => {
      if (event === ApplicationEvent.Launched) {
        receivedSharedItemsHandler.current.setIsApplicationLaunched(true)
      }
    })
  }, [device])

  const injectJS = `
    document.documentElement.style.setProperty('--safe-area-inset-top', '${insets.top}px');
    document.documentElement.style.setProperty('--safe-area-inset-bottom', '${insets.bottom}px');
    document.documentElement.style.setProperty('--safe-area-inset-left', '${insets.left}px');
    document.documentElement.style.setProperty('--safe-area-inset-right', '${insets.right}px');
    true;
  `
  if (Platform.OS === 'android') {
    webViewRef.current?.injectJavaScript(injectJS)
  }

  if (showAndroidWebviewUpdatePrompt) {
    const copy = nativeAlertCopy
    const { accessibilityLanguage, writingDirection } = getNativeAlertLanguage(copy)
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: 'black',
          paddingHorizontal: 24,
        }}
      >
        <Text
          accessibilityRole="header"
          accessibilityLanguage={accessibilityLanguage}
          style={{
            color: 'white',
            fontSize: 20,
            fontWeight: 'bold',
            marginBottom: 20,
            textAlign: 'center',
            writingDirection,
          }}
        >
          {copy.webViewLoadFailed}
        </Text>
        <Text
          accessibilityLanguage={accessibilityLanguage}
          style={{
            color: 'white',
            fontSize: 16,
            marginBottom: 20,
            textAlign: 'center',
            writingDirection,
          }}
        >
          {copy.webViewUpdateMessage}
        </Text>
        <Button
          accessibilityLanguage={accessibilityLanguage}
          title={copy.webViewUpdate}
          onPress={() => {
            setShowAndroidWebviewUpdatePrompt(false)
            device.openUrl('https://play.google.com/store/apps/details?id=com.google.android.webview')
          }}
        />
      </View>
    )
  }

  return (
    <View
      style={
        useFlexLayout
          ? {
              flex: 1,
              backgroundColor: '#000000',
            }
          : {
              height: webViewContainerHeight,
              backgroundColor: '#000000',
              overflow: 'hidden',
            }
      }
    >
      <WebView
        ref={webViewRef}
        source={{ uri: sourceUri }}
        style={{
          backgroundColor: Platform.OS === 'ios' ? 'transparent' : '#000000',
          opacity: didLoadEnd ? 1 : 0,
        }}
        originWhitelist={['*']}
        onError={() => console.error('A WebView error occurred')}
        renderError={(domain, code, description) => (
          <WebViewLoadError copy={nativeAlertCopy} domain={domain} code={code} description={description} />
        )}
        onHttpError={() => console.error('An HTTP error occurred')}
        onMessage={onMessage}
        onContentProcessDidTerminate={() => {
          webViewRef.current?.reload()
        }}
        onRenderProcessGone={() => {
          webViewRef.current?.reload()
        }}
        hideKeyboardAccessoryView={true}
        onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
        allowFileAccess={true}
        allowUniversalAccessFromFileURLs={true}
        injectedJavaScriptBeforeContentLoaded={injectedJS}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={true}
        bounces={false}
        keyboardDisplayRequiresUserAction={false}
        allowsInlineMediaPlayback={requireInlineMediaPlaybackForMomentsFeature}
        mediaPlaybackRequiresUserAction={requireMediaUserInteractionForMomentsFeature}
        scalesPageToFit={true}
        /**
         * This disables the global window scroll but keeps scroll within div elements like lists and textareas.
         * This is needed to prevent the keyboard from pushing the webview up and down when it appears and disappears.
         */
        scrollEnabled={false}
        overScrollMode="never"
        nativeConfig={Platform.select({
          android: {
            component: CustomAndroidWebView,
          } as WebViewNativeConfig,
        })}
        webviewDebuggingEnabled={IsDev}
      />
    </View>
  )
}
