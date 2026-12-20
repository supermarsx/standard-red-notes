import { UIFeature, ComponentPreferencesEntry } from '@standardrednotes/models'
import { IframeComponentFeatureDescription } from '@standardrednotes/features'
import { RunWithPermissionsUseCase } from './UseCase/RunWithPermissionsUseCase'

export interface ComponentViewerRequiresComponentManagerProperties {
  runWithPermissionsUseCase: RunWithPermissionsUseCase

  urlsForActiveThemes: () => string[]

  setComponentPreferences(
    component: UIFeature<IframeComponentFeatureDescription>,
    preferences: ComponentPreferencesEntry,
  ): Promise<void>

  getComponentPreferences(
    component: UIFeature<IframeComponentFeatureDescription>,
  ): ComponentPreferencesEntry | undefined
}
