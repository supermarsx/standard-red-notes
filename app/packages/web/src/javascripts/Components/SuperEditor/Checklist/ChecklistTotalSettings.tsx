import { ChecklistTotalConfig } from './checklistTotals'

export function ChecklistTotalSettings({
  value,
  onChange,
}: {
  value: ChecklistTotalConfig
  onChange: (value: ChecklistTotalConfig) => void
}) {
  const patch = (next: Partial<ChecklistTotalConfig>) => onChange({ ...value, ...next })
  const inputClass = 'border-border bg-default w-full rounded border px-2 py-1 text-sm'
  return (
    <div className="flex w-72 max-w-full flex-col gap-3 p-3 text-sm" onKeyDown={(event) => event.stopPropagation()}>
      <label>
        Label
        <input
          aria-label="Total label"
          className={inputClass}
          value={value.title}
          onChange={(event) => patch({ title: event.target.value })}
        />
      </label>
      <label>
        Scope
        <select
          aria-label="Total scope"
          className={inputClass}
          value={value.scope}
          onChange={(event) => patch({ scope: event.target.value as ChecklistTotalConfig['scope'] })}
        >
          <option value="checklist">This checklist</option>
          <option value="section">Current heading section</option>
          <option value="sections">Multiple heading sections</option>
          <option value="document">Whole note</option>
        </select>
      </label>
      {value.scope === 'sections' && (
        <label>
          Section titles (one per line)
          <textarea
            aria-label="Total section titles"
            className={inputClass}
            value={value.sections.join('\n')}
            onChange={(event) => patch({ sections: event.target.value.split('\n') })}
          />
        </label>
      )}
      <label>
        Show
        <select
          aria-label="Total completion filter"
          className={inputClass}
          value={value.display}
          onChange={(event) => patch({ display: event.target.value as ChecklistTotalConfig['display'] })}
        >
          <option value="breakdown">All, done and not done</option>
          <option value="all">All items</option>
          <option value="done">Done items</option>
          <option value="open">Not-done items</option>
        </select>
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">Recognize amounts</legend>
        {(
          [
            ['parentheses', 'In parentheses: Milk (2.50)'],
            ['currency', 'With currency: Milk £2.50'],
            ['separated', 'After a separator: Milk | 2.50'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <input type="checkbox" checked={value[key]} onChange={(event) => patch({ [key]: event.target.checked })} />
            {label}
          </label>
        ))}
      </fieldset>
      <label>
        Decimal separator
        <select
          aria-label="Total decimal separator"
          className={inputClass}
          value={value.decimal}
          onChange={(event) => patch({ decimal: event.target.value as ChecklistTotalConfig['decimal'] })}
        >
          <option value="auto">Automatic (1,234.56 or 1.234,56)</option>
          <option value=".">Dot (12.50)</option>
          <option value=",">Comma (12,50)</option>
        </select>
      </label>
      {value.scope === 'checklist' && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.includeNested}
            onChange={(event) => patch({ includeNested: event.target.checked })}
          />
          Include nested tasks
        </label>
      )}
      <p className="text-passive-1 text-xs">
        Currencies are totaled separately. Ordinary quantities and dates are ignored. Per-person checklists use your
        completion marks.
      </p>
    </div>
  )
}
