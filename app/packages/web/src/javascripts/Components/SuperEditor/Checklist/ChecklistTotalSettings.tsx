import { ChecklistTotalConfig } from './checklistTotals'
import { useChecklistTotalTranslation } from './useChecklistTotalTranslation'

export function ChecklistTotalSettings({
  value,
  onChange,
}: {
  value: ChecklistTotalConfig
  onChange: (value: ChecklistTotalConfig) => void
}) {
  const { label } = useChecklistTotalTranslation()
  const patch = (next: Partial<ChecklistTotalConfig>) => onChange({ ...value, ...next })
  const inputClass = 'border-border bg-default w-full rounded border px-2 py-1 text-sm'
  return (
    <div className="flex w-72 max-w-full flex-col gap-3 p-3 text-sm" onKeyDown={(event) => event.stopPropagation()}>
      <label>
        {label('checklistTotalLabel')}
        <input
          aria-label={label('checklistTotalLabelAria')}
          placeholder={label('checklistTotalDefaultTitle')}
          className={inputClass}
          value={value.title}
          onChange={(event) => patch({ title: event.target.value })}
        />
      </label>
      <label>
        {label('checklistTotalScope')}
        <select
          aria-label={label('checklistTotalScopeAria')}
          className={inputClass}
          value={value.scope}
          onChange={(event) => patch({ scope: event.target.value as ChecklistTotalConfig['scope'] })}
        >
          <option value="checklist">{label('checklistTotalChecklist')}</option>
          <option value="section">{label('checklistTotalSection')}</option>
          <option value="sections">{label('checklistTotalSections')}</option>
          <option value="document">{label('checklistTotalDocument')}</option>
        </select>
      </label>
      {value.scope === 'sections' && (
        <label>
          {label('checklistTotalSectionTitles')}
          <textarea
            className={inputClass}
            value={value.sections.join('\n')}
            onChange={(event) => patch({ sections: event.target.value.split('\n') })}
          />
        </label>
      )}
      <label>
        {label('checklistTotalShow')}
        <select
          aria-label={label('checklistTotalFilterAria')}
          className={inputClass}
          value={value.display}
          onChange={(event) => patch({ display: event.target.value as ChecklistTotalConfig['display'] })}
        >
          <option value="breakdown">{label('checklistTotalBreakdown')}</option>
          <option value="all">{label('checklistTotalAllItems')}</option>
          <option value="done">{label('checklistTotalDoneItems')}</option>
          <option value="open">{label('checklistTotalOpenItems')}</option>
        </select>
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">{label('checklistTotalRecognize')}</legend>
        {(
          [
            ['parentheses', 'checklistTotalParentheses'],
            ['currency', 'checklistTotalCurrency'],
            ['separated', 'checklistTotalSeparated'],
          ] as const
        ).map(([key, message]) => (
          <label key={key} className="flex items-center gap-2">
            <input type="checkbox" checked={value[key]} onChange={(event) => patch({ [key]: event.target.checked })} />
            {label(message)}
          </label>
        ))}
      </fieldset>
      <label>
        {label('checklistTotalDecimal')}
        <select
          className={inputClass}
          value={value.decimal}
          onChange={(event) => patch({ decimal: event.target.value as ChecklistTotalConfig['decimal'] })}
        >
          <option value="auto">{label('checklistTotalAuto')}</option>
          <option value=".">{label('checklistTotalDot')}</option>
          <option value=",">{label('checklistTotalComma')}</option>
        </select>
      </label>
      {value.scope === 'checklist' && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.includeNested}
            onChange={(event) => patch({ includeNested: event.target.checked })}
          />
          {label('checklistTotalNested')}
        </label>
      )}
      <p className="text-passive-1 text-xs">{label('checklistTotalHelp')}</p>
    </div>
  )
}
