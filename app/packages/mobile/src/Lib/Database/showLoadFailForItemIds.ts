import { Alert } from 'react-native'
import { getNativeAlertCopy } from '../nativeAlertCopy'

export const showLoadFailForItemIds = (failedItemIds: string[], copy = getNativeAlertCopy()) => {
  const text = copy.itemsCouldNotLoadMessage.replace('{{items}}', () => failedItemIds.join('\n'))
  Alert.alert(copy.itemsCouldNotLoad, text, [{ text: copy.ok }])
}
