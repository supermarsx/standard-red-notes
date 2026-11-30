import { useTranslation } from 'react-i18next'
import { FunctionComponent } from 'react'
import { observer } from 'mobx-react-lite'
import Tools from './Tools'
import Defaults from './Defaults'
import Spellcheck from './Spellcheck'
import LabsPane from './Labs/Labs'
import PreferencesPane from '../../PreferencesComponents/PreferencesPane'
import PreferencesSubtabs, { PreferencesSubtab } from '../../PreferencesComponents/PreferencesSubtabs'
import Persistence from './Persistence'
import SmartViews from './SmartViews/SmartViews'
import Moments from './Moments'
import NewNoteDefaults from './NewNoteDefaults'
import Language from './Language'
import AutoEmptyTrash from './AutoEmptyTrash'
import DiaryMode from './DiaryMode'
import TimezonePreference from './TimezonePreference'
import FileUploadPrivacy from './FileUploadPrivacy'
import Updates from './Updates'
import ReloadApp from './ReloadApp'
import SyncConnection from './SyncConnection'
import TodoHeadings from './TodoHeadings'
import ChecklistRecurrence from './ChecklistRecurrence'
import MermaidSourceHighlighting from './MermaidSourceHighlighting'
import CommentsPreferences from './CommentsPreferences'
import PageLayoutDefaults from './PageLayoutDefaults'
import EditorViewDefaults from './EditorViewDefaults'
import EditorBehavior from './EditorBehavior'
import LoadingPreferences from './LoadingPreferences'
import { useApplication } from '@/Components/ApplicationProvider'
import { useTabState } from '@/Components/Tabs/useTabState'

const General: FunctionComponent = () => {
  const application = useApplication()
  const { t } = useTranslation('settings')
  const tabState = useTabState({ defaultTab: 'general' })

  const tabs: PreferencesSubtab[] = [
    {
      id: 'general',
      title: t('preferences:general'),
      icon: 'settings',
      content: (
        <>
          <Language />
          <LoadingPreferences />
          <Persistence application={application} />
          <TimezonePreference application={application} />
          <SyncConnection application={application} />
          <ReloadApp />
        </>
      ),
    },
    {
      id: 'editor',
      title: t('notesEditor'),
      icon: 'pencil',
      content: (
        <>
          <div className="grid grid-cols-1 items-start gap-x-6 xl:grid-cols-2">
            <Defaults application={application} />
            <NewNoteDefaults />
            {/*
            Standard Red Notes (t111 §3): the two heading-derived Todos settings
            and the two recurring-checklist settings. Each also has a surface next
            to the thing it controls (the Todos filter bar, the editor's Checklists
            panel); these are the findable copies, and they share one stored value
            with their counterpart rather than forking it.
          */}
            <TodoHeadings application={application} />
            <ChecklistRecurrence application={application} />
            <EditorBehavior />
            <MermaidSourceHighlighting application={application} />
            <CommentsPreferences />
            <div className="xl:col-span-2">
              <EditorViewDefaults />
            </div>
            <div className="xl:col-span-2">
              <PageLayoutDefaults />
            </div>
            <Spellcheck application={application} />
            <div className="xl:col-span-2">
              <SmartViews application={application} featuresController={application.featuresController} />
            </div>
          </div>
        </>
      ),
    },
    {
      id: 'privacy',
      title: t('privacyData'),
      icon: 'eye-off',
      content: (
        <>
          <FileUploadPrivacy />
          <AutoEmptyTrash application={application} />
        </>
      ),
    },
    {
      id: 'updates',
      title: t('updates'),
      icon: 'sync',
      content: <Updates />,
    },
    {
      id: 'tools',
      title: t('toolsLabs'),
      icon: 'code',
      content: (
        <>
          <Tools application={application} />
          <Moments application={application} />
          <DiaryMode application={application} />
          <LabsPane application={application} />
        </>
      ),
    },
  ]

  return (
    <PreferencesPane>
      <PreferencesSubtabs state={tabState} tabs={tabs} />
    </PreferencesPane>
  )
}

export default observer(General)
