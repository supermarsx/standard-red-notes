import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { getNativeAlertLanguage, isolateNativeAlertValue, type NativeAlertCopy } from './Lib/nativeAlertCopy'

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'black',
    paddingHorizontal: 24,
  },
  title: {
    color: 'white',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 12,
    textAlign: 'center',
  },
  detail: {
    color: 'white',
    textAlign: 'center',
  },
})

type Props = {
  copy: NativeAlertCopy
  domain?: string
  code: number
  description: string
}

export function WebViewLoadError({ copy, domain, code, description }: Props) {
  const { accessibilityLanguage, writingDirection } = getNativeAlertLanguage(copy)
  const textStyle = { writingDirection }
  const formatDetail = (template: string, key: string, value: string) =>
    template.replace(key, () => isolateNativeAlertValue(value, writingDirection))

  return (
    <View style={styles.container} accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" accessibilityLanguage={accessibilityLanguage} style={[styles.title, textStyle]}>
        {copy.webViewLoadFailed}
      </Text>
      {domain ? (
        <Text accessibilityLanguage={accessibilityLanguage} style={[styles.detail, textStyle]}>
          {formatDetail(copy.webViewErrorDomain, '{{domain}}', domain)}
        </Text>
      ) : null}
      <Text accessibilityLanguage={accessibilityLanguage} style={[styles.detail, textStyle]}>
        {formatDetail(copy.webViewErrorCode, '{{code}}', String(code))}
      </Text>
      {description ? (
        <Text accessibilityLanguage={accessibilityLanguage} style={[styles.detail, textStyle]}>
          {formatDetail(copy.webViewErrorDescription, '{{description}}', description)}
        </Text>
      ) : null}
    </View>
  )
}
