import {
  ComponentAction,
  FeatureStatus,
  ComponentViewerInterface,
  ComponentViewerEvent,
  ComponentViewerError,
  ComponentInterface,
  NativeFeatureIdentifier,
  SubscriptionManagerEvent,
} from '@standardrednotes/snjs'
import { FunctionComponent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { FindNativeFeature } from '@standardrednotes/features'
import OfflineRestricted from '@/Components/ComponentView/OfflineRestricted'
import UrlMissing from '@/Components/ComponentView/UrlMissing'
import IsDeprecated from '@/Components/ComponentView/IsDeprecated'
import IssueOnLoading from '@/Components/ComponentView/IssueOnLoading'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { getNoteTypePickerMetadata, useNoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'
import { useApplication } from '../ApplicationProvider'
import { SheetActivity, type SheetController } from './SheetActivity'
import { rewriteComponentUrlForSameOrigin, usePluginsSameOriginConfig } from './pluginsSameOrigin'

interface Props {
  noteController?: SheetController
  componentViewer: ComponentViewerInterface
  requestReload?: (viewer: ComponentViewerInterface) => void
  onLoad?: () => void
  readonly?: boolean
  usedInModal?: boolean
}

/**
 * The maximum amount of time we'll wait for a component
 * to load before displaying error
 */
const MaxLoadThreshold = 4000
const MSToWaitAfterIframeLoadToAvoidFlicker = 35

const IframeFeatureView: FunctionComponent<Props> = ({
  noteController,
  onLoad,
  componentViewer,
  requestReload,
  readonly = false,
  usedInModal = false,
}) => {
  const application = useApplication()

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const loadTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const revealTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const [hasIssueLoading, setHasIssueLoading] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [featureStatus, setFeatureStatus] = useState<FeatureStatus>(componentViewer.getFeatureStatus())
  const [isComponentValid, setIsComponentValid] = useState(() => componentViewer.shouldRender())
  const [error, setError] = useState<ComponentViewerError | undefined>(undefined)
  const [isDeprecationMessageDismissed, setIsDeprecationMessageDismissed] = useState(false)

  const uiFeature = componentViewer.getComponentOrFeatureItem()
  const { featureIdentifier, deprecationMessage } = uiFeature
  const isDeprecatedInCatalog = useMemo(
    () => FindNativeFeature(featureIdentifier)?.deprecated === true,
    [featureIdentifier],
  )
  const isDeprecated =
    Boolean(deprecationMessage?.trim()) || uiFeature.featureDescription?.deprecated === true || isDeprecatedInCatalog
  const { i18n, t } = useTranslation('editor')
  const { copy: pickerCopy } = useNoteTypePickerCopy()
  const componentName = getNoteTypePickerMetadata(
    uiFeature.featureIdentifier,
    { label: uiFeature.displayName },
    pickerCopy,
  ).label
  const loadingLabel = t('noteEditorFeatureLoading', { name: componentName })
  const language = i18n.resolvedLanguage ?? i18n.language
  const [initialSheetLanguage] = useState(language)
  const isSheets = uiFeature.featureIdentifier === NativeFeatureIdentifier.TYPES.SheetsEditor
  const sendSheetLanguage = useCallback(() => {
    if (isSheets && language) {
      // A sandboxed sheet has an opaque origin. Send display settings only to this iframe.
      iframeRef.current?.contentWindow?.postMessage(
        {
          type: 'sn-sheets-direction',
          language,
          direction: i18n.dir(language),
          importOverwrite: t('sheetsImportOverwrite'),
          importSize: t('sheetsImportSize'),
          imageSaveError: t('sheetsImageSaveError'),
        },
        '*',
      )
    }
  }, [isSheets, language, i18n, t])
  useEffect(sendSheetLanguage, [sendSheetLanguage])

  /**
   * Standard Red Notes: when the admin has opted into same-origin plugin rendering
   * AND this component's external `hosted_url` lives under the configured trusted
   * repo base, rewrite the iframe src to the same-origin component-serve route so
   * it loads under the strict CSP `frame-src 'self'`. Any other URL (native
   * components, or a host outside the trusted base) is left unchanged, and until
   * the config loads the original URL is used — so behavior is exactly today's
   * when the opt-in is off. The iframe stays sandboxed WITHOUT allow-same-origin,
   * so same-origin serving grants no access to the parent SN origin.
   */
  const pluginsSameOriginConfig = usePluginsSameOriginConfig(application)
  const iframeSrc = useMemo(() => {
    const url = rewriteComponentUrlForSameOrigin(componentViewer.url || '', pluginsSameOriginConfig)
    if (url && isSheets && initialSheetLanguage && !url.includes('#')) {
      // The widget reads its initial messages synchronously. A fragment keeps
      // the same on-disk and offline-cache path for every locale.
      return `${url}#srn-sheets-locale=${encodeURIComponent(initialSheetLanguage)}`
    }
    return url
  }, [componentViewer.url, pluginsSameOriginConfig, isSheets, initialSheetLanguage])

  const reloadValidityStatus = useCallback(() => {
    setFeatureStatus(componentViewer.getFeatureStatus())
    if (!componentViewer.lockReadonly) {
      componentViewer.setReadonly(featureStatus !== FeatureStatus.Entitled || readonly)
    }
    setIsComponentValid(componentViewer.shouldRender())

    setError(componentViewer.getError())
  }, [componentViewer, featureStatus, readonly])

  useEffect(() => {
    reloadValidityStatus()
  }, [reloadValidityStatus])

  useEffect(() => {
    return application.subscriptions.addEventObserver((event) => {
      if (event === SubscriptionManagerEvent.DidFetchSubscription) {
        reloadValidityStatus()
      }
    })
  }, [application.subscriptions, reloadValidityStatus])

  const dismissDeprecationMessage = () => {
    setIsDeprecationMessageDismissed(true)
  }

  useLayoutEffect(() => {
    setHasIssueLoading(false)
    setIsLoading(!!iframeSrc && isComponentValid)
    if (iframeSrc && isComponentValid) {
      // Allow a slow document to finish. Replacing its iframe here cancels all
      // pending script, stylesheet and font requests and loses load progress.
      loadTimeout.current = setTimeout(() => {
        setIsLoading(false)
        setHasIssueLoading(true)
      }, MaxLoadThreshold)
    }

    return () => {
      clearTimeout(loadTimeout.current)
      clearTimeout(revealTimeout.current)
    }
  }, [componentViewer, iframeSrc, isComponentValid])

  const onIframeLoad = useCallback(() => {
    const iframe = iframeRef.current as HTMLIFrameElement
    const contentWindow = iframe.contentWindow as Window

    clearTimeout(loadTimeout.current)

    try {
      componentViewer.setWindow(contentWindow)
      sendSheetLanguage()
    } catch (error) {
      console.error(error)
    }

    revealTimeout.current = setTimeout(() => {
      setIsLoading(false)
      setHasIssueLoading(false)
      onLoad?.()
    }, MSToWaitAfterIframeLoadToAvoidFlicker)
  }, [componentViewer, onLoad, sendSheetLanguage])

  useEffect(() => {
    const removeFeaturesChangedObserver = componentViewer.addEventObserver((event) => {
      if (event === ComponentViewerEvent.FeatureStatusUpdated) {
        setFeatureStatus(componentViewer.getFeatureStatus())
      }
    })

    return () => {
      removeFeaturesChangedObserver()
    }
  }, [componentViewer])

  useEffect(() => {
    const removeActionObserver = componentViewer.addActionObserver((action, data) => {
      switch (action) {
        case ComponentAction.KeyDown:
          application.keyboardService.handleComponentKeyDown(data.keyboardModifier)
          break
        case ComponentAction.KeyUp:
          application.keyboardService.handleComponentKeyUp(data.keyboardModifier)
          break
        case ComponentAction.Click:
          application.notesController.setContextMenuOpen(false)
          break
        default:
          return
      }
    })
    return () => {
      removeActionObserver()
    }
  }, [componentViewer, application])

  useEffect(() => {
    const unregisterDesktopObserver = application.desktopManager?.registerUpdateObserver(
      (updatedComponent: ComponentInterface) => {
        if (updatedComponent.uuid === uiFeature.uniqueIdentifier.value) {
          requestReload?.(componentViewer)
        }
      },
    )

    return () => {
      unregisterDesktopObserver?.()
    }
  }, [application, requestReload, componentViewer, uiFeature])

  const sandboxAttributes = useMemo(() => {
    /**
     * Component frames must not replace the parent document. On native mobile
     * the parent owns a privileged bridge, so top navigation is a trust-boundary
     * violation even when it follows a user activation.
     */
    const attributes = ['allow-scripts', 'allow-popups', 'allow-modals', 'allow-forms', 'allow-downloads']

    if (uiFeature.isNativeFeature) {
      attributes.push('allow-popups-to-escape-sandbox')
    }

    if (application.isNativeMobileWeb()) {
      /**
       * Native mobile web serves native components through the file:// protocol.
       * Native mobile web also does not use localStorage, unlike the web app.
       * So, components served through the file:// (precompiled editors) will be treated
       * as same origin as the parent app, but will not have meaningful access.
       *
       * Third party components will have a non-file:// origin, and thus don't need this attribute.
       */
      if (uiFeature.isNativeFeature) {
        attributes.push('allow-same-origin')
      }
    }

    return attributes
  }, [application, uiFeature])

  return (
    <>
      {hasIssueLoading && (
        <IssueOnLoading
          componentName={componentName}
          reloadIframe={() => {
            reloadValidityStatus()
            requestReload?.(componentViewer)
          }}
        />
      )}

      {isDeprecated && !isDeprecationMessageDismissed && (
        <IsDeprecated deprecationMessage={deprecationMessage} dismissDeprecationMessage={dismissDeprecationMessage} />
      )}

      {error === ComponentViewerError.OfflineRestricted && <OfflineRestricted />}

      {error === ComponentViewerError.MissingUrl && <UrlMissing componentName={componentName} />}

      {iframeSrc && isComponentValid && (
        <iframe
          className="h-full w-full flex-grow bg-transparent"
          ref={iframeRef}
          onLoad={onIframeLoad}
          title={componentName}
          data-component-viewer-id={componentViewer.identifier}
          frameBorder={0}
          src={iframeSrc}
          sandbox={sandboxAttributes.join(' ')}
          {...(usedInModal && { 'data-used-in-modal': true })}
        >
          {loadingLabel}
        </iframe>
      )}
      {isSheets &&
        uiFeature.isNativeFeature &&
        noteController &&
        iframeSrc &&
        isComponentValid &&
        !isLoading &&
        !hasIssueLoading &&
        !error && <SheetActivity key={componentViewer.identifier} controller={noteController} />}
      {isLoading && (
        <div className="loading-overlay">
          <SkeletonList className="p-4" label={loadingLabel} rowClassName="even:w-4/5" />
        </div>
      )}
    </>
  )
}

export default observer(IframeFeatureView)
