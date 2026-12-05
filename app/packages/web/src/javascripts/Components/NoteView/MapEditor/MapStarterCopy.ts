import i18n from 'i18next'
import { createFamilyTreeStarter, createMindMapStarter } from './MapDocument'

export const createLocalizedMindMapStarter = () =>
  createMindMapStarter({
    root: i18n.t('editor:mapStarterCentralIdea'),
    topic: (index) => i18n.t('editor:mapStarterTopic', { index }),
  })

export const createLocalizedFamilyTreeStarter = () =>
  createFamilyTreeStarter({
    root: i18n.t('editor:mapStarterYou'),
    parent: i18n.t('editor:mapStarterParent'),
  })
