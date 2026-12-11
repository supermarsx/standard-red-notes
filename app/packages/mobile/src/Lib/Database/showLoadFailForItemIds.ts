import { Alert } from 'react-native'
import { getNativeAlertCopy, getNativeAlertLanguage, isolateNativeAlertValue } from '../nativeAlertCopy'

export const showLoadFailForItemIds = (failedItemIds: string[], copy = getNativeAlertCopy()) => {
  const { writingDirection } = getNativeAlertLanguage(copy)
  const itemList = failedItemIds.map((id) => isolateNativeAlertValue(id, writingDirection)).join('\n')
  const text = copy.itemsCouldNotLoadMessage.replace('{{items}}', () => itemList)
  Alert.alert(copy.itemsCouldNotLoad, text, [{ text: copy.ok }])
}
