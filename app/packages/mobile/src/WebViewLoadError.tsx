import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { NativeAlertCopy } from './Lib/nativeAlertCopy'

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
  return (
    <View style={styles.container} accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" style={styles.title}>
        {copy.webViewLoadFailed}
      </Text>
      {domain ? <Text style={styles.detail}>{copy.webViewErrorDomain.replace('{{domain}}', () => domain)}</Text> : null}
      <Text style={styles.detail}>{copy.webViewErrorCode.replace('{{code}}', String(code))}</Text>
      {description ? (
        <Text style={styles.detail}>{copy.webViewErrorDescription.replace('{{description}}', () => description)}</Text>
      ) : null}
    </View>
  )
}
