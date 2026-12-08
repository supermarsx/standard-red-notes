/**
 * Super editor surfaces: list marker presets, the toolbar's line sort and
 * de-duplicate menu, the Insert tab's images section, the drawing block header,
 * the multi-cursor replace prompt and the symbol picker's category captions.
 */
const superEditorSurfaces = {
  listMarker_disc: 'Disc',
  listMarker_circle: 'Circle',
  listMarker_square: 'Square',
  listMarker_dash: 'Dash',
  listMarker_arrow: 'Arrow',
  'listMarker_arrow-alt': 'Alt arrow',
  listMarker_triangle: 'Triangle',
  listMarker_diamond: 'Diamond',
  listMarker_star: 'Star',
  listMarker_chevron: 'Chevron',
  listMarker_tickbox: 'Checkbox',
  listMarker_cross: 'Cross',
  listMarker_none: 'None',
  listMarker_legal: '1.1.1 (legal)',
  'lineOperation_natural-asc': 'Numeric ascending (natural)',
  'lineOperation_natural-desc': 'Numeric descending (natural)',
  'lineOperation_length-asc': 'Shortest line first',
  'lineOperation_length-desc': 'Longest line first',
  lineOperation_reverse: 'Reverse line order',
  lineOperation_dedupe: 'Remove duplicate lines',
  'lineOperation_dedupe-ci': 'Remove duplicates (ignore case)',
  excalidrawExpand: 'Expand',
  excalidrawCollapse: 'Collapse',
  insertSectionImages: 'Images',
  symbolCategory_common: 'Common',
  symbolCategory_arrows: 'Arrows',
  symbolCategory_math: 'Math',
  symbolCategory_greek: 'Greek',
  symbolCategory_currency: 'Currency',
  symbolCategory_punctuation: 'Punctuation',
  symbolCategory_shapes: 'Shapes',
  symbolCategory_latin: 'Latin',
  multiCursorReplaceAllPrompt_one: 'Replace {{count, number}} occurrence of “{{term}}” with:',
  multiCursorReplaceAllPrompt_other: 'Replace all {{count, number}} occurrences of “{{term}}” with:',
}

export default superEditorSurfaces
