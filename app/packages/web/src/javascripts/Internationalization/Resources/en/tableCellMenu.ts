const tableCellMenu = {
  tableWidthHeading: 'Table width',
  tableWidthFitContent: 'Fit content',
  tableWidthFixedColumns: 'Fixed columns',
  tableWidthEqualColumns: 'Equal columns',
  tableWidthFitContentHelp:
    'The table is only as wide as its content needs, up to a readable maximum. Fixed column widths act as minimums. Percentage widths need a defined table width.',
  tableWidthFullHelp: 'The table fills the width of the note. Column widths act as a minimum.',
  tableWidthFixedColumnsHelp:
    'Your column widths are used exactly. When you size every column, the table is exactly as wide as their combined widths. Automatic columns use the remaining width.',
  tableWidthEqualColumnsHelp: 'Every column gets the same share of the width. Per-column widths are kept but not used.',
  tableWidthUnrecognized:
    'This table has a saved width setting this version does not recognize. It is showing as “{{method}}” until you choose one.',
  tableColumnHeading: 'Column {{column, number}} of {{total, number}}',
  tableColumnWidthFixed: 'Fixed width',
  tableColumnWidthPercent: 'Percentage',
  tableColumnWidthInput: 'Width ({{unit}})',
  tableColumnWidthRange: 'Between {{min, number}} and {{max, number}} {{unit}}',
  tableColumnWidthUnrecognized:
    'This column has a saved width this version does not recognize, so no width is being applied to it.',
  tableColumnWidthClamped:
    'The saved width was outside the allowed range, so {{value, number}} {{unit}} is being used.',
  tableColumnWidthSuspended: '“{{method}}” is on, so per-column widths are kept but not applied.',
  tableColumnWidthIgnored:
    '“{{content}}” sizes the table to its content, so a percentage has nothing to measure against and is not applied. Use a fixed width, or choose “{{full}}” or “{{fixed}}”.',
  tableHeadersHeading: 'Headers',
  tableHeadersDifferentiated: 'Differentiated headers',
  tableHeadersHelp:
    'Turning this off changes the header’s appearance only. Header rows and columns stay headers, in exports and for screen readers.',
  tableHeadersUnrecognized:
    'This table has a saved header setting this version does not recognize, so headers are shown as differentiated.',
  tableMergeCells: 'Merge cells',
  tableUnmergeCells: 'Unmerge cells',
  tableActionsMenu: 'Table actions menu',
  tableHeadersAndTable: 'Headers and whole table',
  tableRemoveRowHeader: 'Remove row header',
  tableAddRowHeader: 'Add row header',
  tableRemoveColumnHeader: 'Remove column header',
  tableAddColumnHeader: 'Add column header',
  tableOpenActionsMenu: 'Open table actions menu',
  tableActionsTitle: 'Table actions',
  tableInsertRowsAbove_one: 'Insert {{count, number}} row above',
  tableInsertRowsBelow_one: 'Insert {{count, number}} row below',
  tableInsertColumnsLeft_one: 'Insert {{count, number}} column left',
  tableInsertColumnsRight_one: 'Insert {{count, number}} column right',
  tableInsertRowsAbove_other: 'Insert {{count, number}} rows above',
  tableInsertRowsBelow_other: 'Insert {{count, number}} rows below',
  tableInsertColumnsLeft_other: 'Insert {{count, number}} columns left',
  tableInsertColumnsRight_other: 'Insert {{count, number}} columns right',
}

export default tableCellMenu
