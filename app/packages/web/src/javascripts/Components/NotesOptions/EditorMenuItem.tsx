import { UIFeature, EditorFeatureDescription, IframeComponentFeatureDescription } from '@standardrednotes/snjs'

export type EditorMenuItem = {
  uiFeature: UIFeature<EditorFeatureDescription | IframeComponentFeatureDescription>
  isEntitled: boolean
}
