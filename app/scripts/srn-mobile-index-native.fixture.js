import React from 'react'
import { ContentType } from '@standardnotes/snjs'
import { AppRegistry, Platform, Settings, Text, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createMMKV } from 'react-native-mmkv'
import { Database } from './src/Lib/Database/Database'
import { name as appName } from './app.json'

const workspace = 'ci-native-persistence'
const foreign = 'ci-foreign-persistence'
const flag = 'ci-native-persistence-fixture-ready'
const key = (id) => workspace + '-Item-' + id
const payload = (uuid, content_type) => ({
  uuid, content_type, updated_at: new Date(0), content: 'synthetic-opaque-bytes:' + uuid,
})

function requireCheck(ok, label) {
  if (!ok) throw new Error(label)
}

async function probe() {
  const database = new Database(workspace)
  const metadata = createMMKV({ id: workspace })
  if ((await AsyncStorage.getItem(flag)) == null) {
    await database.setItems([payload('note', 'Note'), payload('item-key', ContentType.TYPES.ItemsKey)])
    await new Database(foreign).setItems([payload('foreign-note', 'Note')])
    requireCheck(metadata.getString(key('item-key') + '-Metadata'), 'seed metadata absent')
    metadata.remove(key('item-key') + '-Metadata')
    requireCheck(!metadata.getString(key('item-key') + '-Metadata'), 'metadata removal failed')
    requireCheck(await AsyncStorage.getItem(key('item-key')), 'seed bytes absent')
    await AsyncStorage.setItem(flag, 'ready')
    return 'SRN_PERSISTENCE_SEEDED'
  }

  requireCheck(!metadata.getString(key('item-key') + '-Metadata'), 'missing metadata not retained')
  const before = await Promise.all(['note', 'item-key'].map((id) => AsyncStorage.getItem(key(id))))
  requireCheck(before.every(Boolean), 'payload missing before recover')
  const result = await database.getLoadChunks({ batchSize: 1, contentTypePriority: [], uuidPriority: [] })
  requireCheck(JSON.stringify(result.keys.itemsKeys.keys) === JSON.stringify([key('item-key')]), 'priority missing')
  const ordinary = result.keys.remainingChunks.flatMap((chunk) => chunk.keys)
  requireCheck(JSON.stringify(ordinary) === JSON.stringify([key('note')]), 'wrong ordinary scope')
  const loaded = await database.multiGet([...result.keys.itemsKeys.keys, ...ordinary])
  requireCheck(loaded.length === 2 && loaded.every((row) => row.content === 'synthetic-opaque-bytes:' + row.uuid), 'wrong payload')
  const after = await Promise.all(['note', 'item-key'].map((id) => AsyncStorage.getItem(key(id))))
  requireCheck(JSON.stringify(before) === JSON.stringify(after), 'payload rewritten')
  requireCheck(!metadata.getString(key('item-key') + '-Metadata'), 'metadata unexpectedly written')
  return 'SRN_PERSISTENCE_RECOVERED'
}

function Fixture() {
  const [status, setStatus] = React.useState('SRN_PERSISTENCE_RUNNING')
  React.useEffect(() => {
    const report = (result) => {
      if (Platform.OS === 'ios') {
        Settings.set({ SrnPersistenceDiagnosticStatus: result })
      }
      setStatus(result)
    }
    probe().then(report, (error) => report('SRN_PERSISTENCE_FAILED: ' + error.message))
  }, [])
  return React.createElement(View, { style: { padding: 48, backgroundColor: 'white', flex: 1 } },
    React.createElement(Text, { accessibilityLabel: status, style: { color: 'black' } }, status))
}

AppRegistry.registerComponent(appName, () => Fixture)
