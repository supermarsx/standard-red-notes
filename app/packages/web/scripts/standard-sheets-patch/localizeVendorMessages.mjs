// These expressions are tied to the Kendo version bundled with Standard Sheets.
export function localizeVendorMessages(source) {
  const validation = 'e.spreadsheet.messages.dialogs.validationDialog'
  const criterion = `${validation}.criteria[this.criterion]||this.criterion`
  const severity = `this.hintTitleTemplate===this.defaultHintTitle?(${validation}.hintSeverity?.[this.type]||this.type):this.type`
  const moreTools = 'k.spreadsheet?.messages.toolbar.moreTools||"More tools"'
  const colourSliders =
    't.element.find(".k-hue-slider [role=slider],input.k-hue-slider").attr("aria-label",o.hue),' +
    't.element.find(".k-alpha-slider [role=slider],input.k-alpha-slider").attr("aria-label",o.opacity),'
  const dayPeriodOutput = '"output += time.hours < 12 ? "+JSON.stringify(n.am)+" : "+JSON.stringify(n.pm)+"; "'
  const localDayPeriod =
    'd+=n.am==="AM"&&n.pm==="PM"?' +
    "\"output += time.hours < 12 ? (culture.calendar?.AM?.[0] || 'AM') : " +
    "(culture.calendar?.PM?.[0] || 'PM'); \":" +
    dayPeriodOutput
  const replacements = [
    [
      'title:t.title||"Error",text:t.body?t.body:s[t.type]',
      'title:t.title||e.spreadsheet.messages.view.errorTitle||"Error",text:t.body?t.body:s[t.type]',
      2,
    ],
    ['e.format(this.defaultHintMessage,this.criterion,', `e.format(this.defaultHintMessage,${criterion},`, 1],
    ['e.format(this.hintTitleTemplate,this.type)', `e.format(this.hintTitleTemplate,${severity})`, 1],
    [
      'this.hintTitleTemplate=this.defaultHintTitle,this.buildMessages()',
      'this.hintTitleTemplate=this.defaultHintTitle,this.setHintMessageTemplate(),this.buildMessages()',
      1,
    ],
    // Toolbar navigation must use stable identifiers when tab and button text changes.
    [
      'this._view.tabstrip.element.find("li.k-state-active").text().toLowerCase()',
      'this._view.tabstrip.options.dataSource[this._view.tabstrip.select().index()].id',
      2,
    ],
    ['.k-spreadsheet-quick-access-toolbar [title=Redo]', '.k-spreadsheet-quick-access-toolbar [data-action=redo]', 1],
    [
      't.overflowAnchor=e(a.overflowAnchor).addClass(M),',
      `t.overflowAnchor=e(a.overflowAnchor).addClass(M).attr({title:${moreTools},"aria-label":${moreTools}}),`,
      1,
    ],
    [
      'kendoFlatColorPicker().data("kendoFlatColorPicker"),i=e.observable',
      `kendoFlatColorPicker({messages:o}).data("kendoFlatColorPicker"),${colourSliders}a.title(o.customColor),i=e.observable`,
      1,
    ],
    [
      'this.iframe.setAttribute("title","Spreadsheet clipboard iframe")',
      'this.iframe.setAttribute("title",e.spreadsheet.messages.view.clipboardFrame||"Spreadsheet clipboard")',
      1,
    ],
    [
      'width:640,title:"Errors in import",template:',
      'width:640,title:a("importErrorDialog.title","Import errors"),template:',
      1,
    ],
    [
      'We encountered #= errors.length # errors while reading this file.  Please be aware that some formulas might be missing, or contain invalid results.',
      '#: kendo.format(messages.importErrorDialog.summary,errors.length) #',
      1,
    ],
    [
      '<th>Context</th><th>Error message</th>',
      '<th>#: messages.importErrorDialog.context #</th><th>#: messages.importErrorDialog.error #</th>',
      1,
    ],
    [
      'i.setDataSource([{format:f.automatic,name:M.formatTypes.automatic}',
      'i.setDataSource(window.srnSheetsLanguage?.quickFormats()||[{format:f.automatic,name:M.formatTypes.automatic}',
      1,
    ],
    [`d+=${dayPeriodOutput}`, localDayPeriod, 1],
  ]
  for (const [original, replacement, count] of replacements) {
    if (source.split(replacement).length - 1 === count) {
      continue
    }
    if (source.split(original).length - 1 !== count) {
      throw new Error(`Spreadsheet message integration changed: ${original}`)
    }
    source = source.replaceAll(original, replacement)
  }
  return source
}
