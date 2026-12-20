import { Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { WebApplication } from '@/Application/WebApplication'
import {
  ApplicationEvent,
  NativeFeatureIdentifier,
  FeatureStatus,
  FindNativeFeature,
  PrefKey,
  PrefDefaults,
} from '@standardrednotes/snjs'
import { Fragment, FunctionComponent, useCallback, useEffect, useState } from 'react'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import PreferencesGroup from '../../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../../PreferencesComponents/PreferencesSegment'
import LabsFeature from './LabsFeature'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import { featureTrunkVaultsEnabled } from '@/FeatureTrunk'
import { useTranslation } from 'react-i18next'

type ExperimentalFeatureItem = {
  identifier: string
  name: string
  description: string
  isEnabled: boolean
  isEntitled: boolean
}

type Props = {
  application: {
    features: WebApplication['features']
    getPreference: WebApplication['getPreference']
    setPreference: WebApplication['setPreference']
    addSingleEventObserver: WebApplication['addSingleEventObserver']
  }
}

const LabsPane: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation(['settings', 'preferences'])
  const [experimentalFeatures, setExperimentalFeatures] = useState<ExperimentalFeatureItem[]>([])

  const [isPaneGesturesEnabled, setIsPaneGesturesEnabled] = useState(() =>
    application.getPreference(PrefKey.PaneGesturesEnabled, PrefDefaults[PrefKey.PaneGesturesEnabled]),
  )
  useEffect(() => {
    return application.addSingleEventObserver(ApplicationEvent.PreferencesChanged, async () => {
      setIsPaneGesturesEnabled(
        application.getPreference(PrefKey.PaneGesturesEnabled, PrefDefaults[PrefKey.PaneGesturesEnabled]),
      )
    })
  }, [application])

  const reloadExperimentalFeatures = useCallback(() => {
    const experimentalFeatures = application.features
      .getExperimentalFeatures()
      .map((featureIdentifier) => {
        const feature = FindNativeFeature(featureIdentifier)
        return {
          identifier: featureIdentifier,
          name: feature?.name ?? featureIdentifier,
          description: feature?.description ?? '',
          isEnabled: application.features.isExperimentalFeatureEnabled(featureIdentifier),
          isEntitled:
            application.features.getFeatureStatus(NativeFeatureIdentifier.create(featureIdentifier).getValue()) ===
            FeatureStatus.Entitled,
        }
      })
      .filter((feature) => {
        if (feature.identifier !== NativeFeatureIdentifier.TYPES.Vaults) {
          return true
        }

        return featureTrunkVaultsEnabled()
      })
    setExperimentalFeatures(experimentalFeatures)
  }, [application])

  useEffect(() => {
    reloadExperimentalFeatures()
  }, [reloadExperimentalFeatures])

  const premiumModal = usePremiumModal()

  const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)
  const canShowPaneGesturesOption = isMobileScreen && typeof isPaneGesturesEnabled === 'boolean'

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('preferences:labs')}</Title>
        <div>
          {canShowPaneGesturesOption && (
            <LabsFeature
              name={t('labsPaneGestures')}
              description={t('labsPaneGesturesDetail')}
              isEnabled={isPaneGesturesEnabled}
              toggleFeature={() => {
                void application.setPreference(PrefKey.PaneGesturesEnabled, !isPaneGesturesEnabled)
              }}
            />
          )}
          {experimentalFeatures.map(({ identifier, name, description, isEnabled, isEntitled }, index) => {
            const isVaultsFeature = identifier === NativeFeatureIdentifier.TYPES.Vaults
            const featureName = isVaultsFeature ? t('labsPrivateVaults') : name
            const featureDescription = isVaultsFeature ? t('labsPrivateVaultsDetail') : description
            const toggleFeature = () => {
              if (!isEntitled) {
                premiumModal.activate(featureName)
                return
              }

              application.features.toggleExperimentalFeature(identifier)
              reloadExperimentalFeatures()
            }

            const showHorizontalSeparator = experimentalFeatures.length > 1 && index !== experimentalFeatures.length - 1

            return (
              <Fragment key={identifier}>
                <LabsFeature
                  name={featureName}
                  description={featureDescription}
                  toggleFeature={toggleFeature}
                  isEnabled={isEnabled}
                />
                {showHorizontalSeparator && <HorizontalSeparator classes="mt-2.5 mb-3" />}
              </Fragment>
            )
          })}
          {experimentalFeatures.length === 0 && !canShowPaneGesturesOption && (
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <Text>{t('labsNoExperimentalFeatures')}</Text>
              </div>
            </div>
          )}
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default LabsPane
