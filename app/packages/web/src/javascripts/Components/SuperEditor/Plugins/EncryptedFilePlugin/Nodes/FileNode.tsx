import React from 'react'
import { DOMExportOutput, EditorConfig, ElementFormatType, LexicalEditor, LexicalUpdateJSON, NodeKey } from 'lexical'
import { DecoratorBlockNode } from '@lexical/react/LexicalDecoratorBlockNode'
import { $createFileNode } from './FileUtils'
import FileComponent from './FileComponent'
import { SerializedFileNode } from './SerializedFileNode'
import { ItemNodeInterface } from '../../ItemNodeInterface'
import { ImageFloat } from '../../ImageTools/ImageToolsTypes'
import { getAttachmentExportCopy, type AttachmentExportCopy } from '@/Utils/localizedAttachmentExport'

export class FileNode extends DecoratorBlockNode implements ItemNodeInterface {
  __id: string
  __zoomLevel: number
  // Word-style image attributes (backward-compatible: undefined/defaults for old notes).
  __width: number | undefined
  __caption: string | undefined
  __float: ImageFloat
  // Fold/collapse state. undefined = no explicit choice; the component expands
  // only safely classified images and keeps every generic attachment compact.
  __collapsed: boolean | undefined
  private __exportLabel?: string

  static getType(): string {
    return 'snfile'
  }

  constructor(
    id: string,
    format?: ElementFormatType,
    key?: NodeKey,
    zoomLevel?: number,
    width?: number,
    caption?: string,
    float?: ImageFloat,
    collapsed?: boolean,
  ) {
    super(format, key)
    this.__id = id
    this.__zoomLevel = zoomLevel || 100
    this.__width = width
    this.__caption = caption
    this.__float = float || 'none'
    this.__collapsed = collapsed
  }

  static clone(node: FileNode): FileNode {
    const clone = new FileNode(
      node.__id,
      node.__format,
      node.__key,
      node.__zoomLevel,
      node.__width,
      node.__caption,
      node.__float,
      node.__collapsed,
    )
    clone.__exportLabel = node.__exportLabel
    return clone
  }

  static importJSON(serializedNode: SerializedFileNode): FileNode {
    return $createFileNode(serializedNode.fileUuid).updateFromJSON(serializedNode)
  }

  updateFromJSON(serializedNode: LexicalUpdateJSON<SerializedFileNode>): this {
    return super
      .updateFromJSON(serializedNode)
      .setZoomLevel(serializedNode.zoomLevel)
      .setWidth(serializedNode.width)
      .setCaption(serializedNode.caption)
      .setFloat(serializedNode.float ?? 'none')
      .setCollapsed(serializedNode.collapsed)
  }

  exportJSON(): SerializedFileNode {
    return {
      ...super.exportJSON(),
      fileUuid: this.getId(),
      zoomLevel: this.__zoomLevel,
      width: this.__width,
      caption: this.__caption,
      float: this.__float,
      collapsed: this.__collapsed,
    }
  }

  static importDOM(): null {
    // Generic HTML is an untrusted interchange format. Persisted editor state
    // and same-editor clipboard operations use Lexical JSON, so accepting a
    // forgeable data attribute here would only let pasted HTML manufacture a
    // live reference to an encrypted file.
    return null
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement('span')
    const text = document.createTextNode(this.getTextContent())
    element.append(text)
    return { element }
  }

  getId(): string {
    return this.__id
  }

  getTextContent(_includeInert?: boolean | undefined, _includeDirectionless?: false | undefined): string {
    return this.__exportLabel ?? getAttachmentExportCopy().namedFile(this.__id)
  }

  setExportLabel(copy: AttachmentExportCopy): void {
    this.getWritable().__exportLabel = copy.namedFile(this.getId())
  }

  setZoomLevel(zoomLevel: number): this {
    const self = this.getWritable()
    self.__zoomLevel = zoomLevel
    return self
  }

  setWidth(width: number | undefined): this {
    const self = this.getWritable()
    self.__width = width
    return self
  }

  setCaption(caption: string | undefined): this {
    const self = this.getWritable()
    self.__caption = caption
    return self
  }

  setFloat(float: ImageFloat): this {
    const self = this.getWritable()
    self.__float = float
    return self
  }

  setCollapsed(collapsed: boolean | undefined): this {
    const self = this.getWritable()
    self.__collapsed = collapsed
    return self
  }

  decorate(_editor: LexicalEditor, config: EditorConfig): React.JSX.Element {
    const embedBlockTheme = config.theme.embedBlock || {}
    const className = {
      base: embedBlockTheme.base || '',
      focus: embedBlockTheme.focus || '',
    }

    return (
      <FileComponent
        className={className}
        format={this.__format}
        setFormat={this.setFormat.bind(this)}
        nodeKey={this.getKey()}
        fileUuid={this.__id}
        zoomLevel={this.__zoomLevel}
        setZoomLevel={this.setZoomLevel.bind(this)}
        width={this.__width}
        setWidth={this.setWidth.bind(this)}
        caption={this.__caption}
        setCaption={this.setCaption.bind(this)}
        float={this.__float}
        setFloat={this.setFloat.bind(this)}
        collapsed={this.__collapsed}
        setCollapsed={this.setCollapsed.bind(this)}
      />
    )
  }
}
