import { setDOMUnmanaged } from 'lexical'
import { CALENDAR_ICON_PATHS, CALENDAR_ICON_VIEW_BOX } from '@/Components/Icon/MediaIcons'
import i18n from '@/Internationalization/i18n'
import labels from '@/Internationalization/Resources/en/ribbonAndChecklist'
import {
  checklistDueAtToLocalInput,
  composeChecklistDueLocalInput,
  formatChecklistDue,
  resolveChecklistDueAtLocalInput,
  splitChecklistDueLocalInput,
} from './checklistDueDate'
import {
  CHECKLIST_RECURRENCE_MAX_INTERVAL,
  checklistRecurrenceSummary,
  normalizeChecklistRecurrence,
  type ChecklistRecurrence,
  type ChecklistRecurrenceChoice,
  type ChecklistRecurrenceUnit,
} from './checklistRecurrence'

export const CHECKLIST_DUE_SHELL_ATTR = 'data-checklist-due-shell'
export const CHECKLIST_DUE_ACTION_ATTR = 'data-checklist-due-action'
export const CHECKLIST_ITEM_MENU_ATTR = 'data-checklist-item-menu'
export const CHECKLIST_DUE_INPUT_ATTR = 'data-checklist-due-input'
export const CHECKLIST_DUE_TIME_INPUT_ATTR = 'data-checklist-due-time-input'
export const CHECKLIST_SCHEDULE_PANEL_ATTR = 'data-checklist-schedule-panel'
export const CHECKLIST_RECURRENCE_PRESET_ATTR = 'data-checklist-recurrence-preset'
export const CHECKLIST_RECURRENCE_INTERVAL_ATTR = 'data-checklist-recurrence-interval'
export const CHECKLIST_RECURRENCE_UNIT_ATTR = 'data-checklist-recurrence-unit'
export const CHECKLIST_RECURRENCE_CUSTOM_ATTR = 'data-checklist-recurrence-custom'
export const CHECKLIST_SCHEDULE_STATUS_ATTR = 'data-checklist-schedule-status'

/**
 * Standard Red Notes: the schedule affordance is revealed only for the row the
 * user is "on". Three attributes drive that, and they are the DOM contract the
 * reveal tests assert against (CSS alone would be unverifiable in jsdom):
 *
 * - `CHECKLIST_ACTIVE_ITEM_ATTR` on the `<li>` — the row holding the caret.
 * - `CHECKLIST_DUE_REVEAL_ATTR` on the shell — 'active' | 'inactive'.
 * - `CHECKLIST_SCHEDULE_OPEN_ATTR` on the shell — pins it open while the panel
 *   is showing, so the control cannot vanish out from under an open dialog.
 *
 * An inactive row keeps the button in the DOM (so nothing reflows as the caret
 * moves) but takes it out of the accessibility tree and the tab order, which is
 * the assertable meaning of "absent" for keyboard and screen-reader users. CSS
 * additionally reveals it on `:hover` / `:focus-within` for mouse users — that
 * is a progressive enhancement on top of the caret rule, never the only path.
 */
export const CHECKLIST_ACTIVE_ITEM_ATTR = 'data-checklist-active'
export const CHECKLIST_DUE_REVEAL_ATTR = 'data-checklist-due-reveal'
export const CHECKLIST_SCHEDULE_OPEN_ATTR = 'data-checklist-schedule-open'

const PRINT_EXCLUDE_ATTR = 'data-srn-print-exclude'
const SVG_NS = 'http://www.w3.org/2000/svg'
let schedulePanelSequence = 0

type ScheduleLabel = keyof typeof labels
function scheduleLabel(key: ScheduleLabel, values: Record<string, string> = {}) {
  return i18n.isInitialized
    ? i18n.t(key, { ns: 'editor', ...values })
    : labels[key].replace(/{{(\w+)}}/g, (placeholder, name: string) => values[name] ?? placeholder)
}

const dueDateLabels = {
  completed: () => scheduleLabel('scheduleCompleted'),
  overdue: (duration: string) => scheduleLabel('scheduleOverdue', { duration }),
  remaining: (duration: string) => scheduleLabel('scheduleRemaining', { duration }),
  summary: (date: string, status: string) => scheduleLabel('scheduleSummary', { date, status }),
}

/** Build the app's calendar glyph as imperative DOM (same paths as CalendarIcon). */
function createCalendarIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', CALENDAR_ICON_VIEW_BOX)
  svg.setAttribute('focusable', 'false')
  // The button carries the accessible name; the glyph itself is decorative.
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('class', 'checklist-due-icon')
  for (const path of CALENDAR_ICON_PATHS) {
    const element = document.createElementNS(SVG_NS, 'path')
    element.setAttribute('d', path.d)
    if (path.evenOdd) {
      element.setAttribute('fill-rule', 'evenodd')
      element.setAttribute('clip-rule', 'evenodd')
    }
    svg.appendChild(element)
  }
  return svg
}

function createButton(action: string, label: string): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute(CHECKLIST_DUE_ACTION_ATTR, action)
  button.setAttribute('contenteditable', 'false')
  button.setAttribute('aria-label', label)
  return button
}

function option(value: string, label: string): HTMLOptionElement {
  const result = document.createElement('option')
  result.value = value
  result.textContent = label
  return result
}

function localizeSchedule(shell: HTMLElement): void {
  const language = i18n.resolvedLanguage || i18n.language
  if (!language || shell.lang === language) {
    return
  }
  shell.lang = language
  const setLabel = (selector: string, key: ScheduleLabel, title = false) => {
    const element = shell.querySelector<HTMLElement>(selector)
    if (element) {
      const label = scheduleLabel(key)
      element.setAttribute('aria-label', label)
      if (title) {
        element.title = label
      }
    }
  }
  const setPrefix = (attribute: string, key: ScheduleLabel) => {
    const prefix = shell.querySelector(`[${attribute}]`)?.parentElement?.firstChild
    if (prefix?.nodeType === Node.TEXT_NODE) {
      prefix.textContent = scheduleLabel(key) + ' '
    }
  }
  setLabel(`[${CHECKLIST_ITEM_MENU_ATTR}]`, 'checklistItemActions', true)
  setLabel(`[${CHECKLIST_SCHEDULE_PANEL_ATTR}]`, 'scheduleDialog')
  setLabel(`[${CHECKLIST_DUE_INPUT_ATTR}]`, 'scheduleDueDate')
  setLabel(`[${CHECKLIST_DUE_TIME_INPUT_ATTR}]`, 'scheduleDueTime')
  const time = shell.querySelector<HTMLInputElement>(`[${CHECKLIST_DUE_TIME_INPUT_ATTR}]`)
  if (time) {
    time.title = scheduleLabel('scheduleTimeHint')
  }
  setLabel(`[${CHECKLIST_RECURRENCE_PRESET_ATTR}]`, 'scheduleRecurrence')
  setLabel(`[${CHECKLIST_RECURRENCE_INTERVAL_ATTR}]`, 'scheduleCustomInterval')
  setLabel(`[${CHECKLIST_RECURRENCE_UNIT_ATTR}]`, 'scheduleCustomUnit')
  setPrefix(CHECKLIST_DUE_INPUT_ATTR, 'scheduleDueField')
  setPrefix(CHECKLIST_DUE_TIME_INPUT_ATTR, 'scheduleTimeField')
  setPrefix(CHECKLIST_RECURRENCE_PRESET_ATTR, 'scheduleRepeatField')
  setPrefix(CHECKLIST_RECURRENCE_INTERVAL_ATTR, 'scheduleEveryField')
  for (const [attribute, keyPrefix] of [
    [CHECKLIST_RECURRENCE_PRESET_ATTR, 'scheduleRepeat_'],
    [CHECKLIST_RECURRENCE_UNIT_ATTR, 'scheduleUnit_'],
  ]) {
    shell.querySelectorAll<HTMLOptionElement>(`[${attribute}] option`).forEach((element) => {
      element.label = scheduleLabel(`${keyPrefix}${element.value}` as ScheduleLabel)
    })
  }
  for (const [action, labelKey, textKey] of [
    ['save-schedule', 'scheduleSaveLabel', 'scheduleSave'],
    ['cancel-schedule', 'scheduleCancelLabel', 'scheduleCancel'],
    ['clear-schedule', 'scheduleClearLabel', 'scheduleClear'],
  ] as const) {
    const selector = `[${CHECKLIST_DUE_ACTION_ATTR}="${action}"]`
    setLabel(selector, labelKey)
    const button = shell.querySelector(selector)
    if (button) {
      button.textContent = scheduleLabel(textKey)
    }
  }
}

export function createChecklistDueShell(): HTMLSpanElement {
  const shell = document.createElement('span')
  shell.setAttribute(CHECKLIST_DUE_SHELL_ATTR, 'true')
  shell.setAttribute('contenteditable', 'false')
  shell.setAttribute(CHECKLIST_DUE_REVEAL_ATTR, 'inactive')
  shell.className = 'checklist-due-shell'
  setDOMUnmanaged(shell, { captureSelection: true })

  const label = document.createElement('span')
  label.setAttribute('data-checklist-due-label', 'true')
  label.className = 'checklist-due-label'
  shell.appendChild(label)

  const controls = document.createElement('span')
  controls.setAttribute(PRINT_EXCLUDE_ATTR, 'true')
  controls.className = 'checklist-due-controls'

  // Icon-only trigger: a neat calendar glyph rather than a wordy button, so a
  // checklist row reads as a task and not as a row of controls. Icon-only does
  // NOT mean anonymous — it keeps its aria-label (set/refreshed in
  // syncChecklistDueShell) and a matching `title` for the hover tooltip.
  const edit = createButton('edit-schedule', 'Add due date and recurrence')
  edit.className = 'checklist-due-button checklist-due-icon-button'
  edit.title = 'Add due date and recurrence'
  edit.appendChild(createCalendarIcon())
  edit.setAttribute('aria-haspopup', 'dialog')
  edit.setAttribute('aria-expanded', 'false')
  controls.appendChild(edit)
  const menu = document.createElement('button')
  menu.type = 'button'
  menu.className = 'checklist-due-button checklist-due-icon-button'
  menu.setAttribute(CHECKLIST_ITEM_MENU_ATTR, '')
  menu.setAttribute('aria-label', 'Checklist item actions')
  menu.setAttribute('aria-haspopup', 'menu')
  menu.title = 'Checklist item actions'
  menu.textContent = '⋯'
  controls.appendChild(menu)

  const panel = document.createElement('span')
  panel.id = `srn-checklist-schedule-${++schedulePanelSequence}`
  edit.setAttribute('aria-controls', panel.id)
  panel.setAttribute(CHECKLIST_SCHEDULE_PANEL_ATTR, 'true')
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-modal', 'false')
  panel.setAttribute('aria-label', 'Checklist schedule')
  panel.className = 'checklist-schedule-panel'
  panel.hidden = true

  const dueLabel = document.createElement('label')
  dueLabel.className = 'checklist-schedule-field'
  dueLabel.append('Due ')
  const input = document.createElement('input')
  input.type = 'date'
  input.setAttribute(CHECKLIST_DUE_INPUT_ATTR, 'true')
  input.setAttribute('contenteditable', 'false')
  input.setAttribute('aria-label', 'Checklist due date')
  input.className = 'checklist-due-input'
  dueLabel.appendChild(input)
  panel.appendChild(dueLabel)

  // The time is deliberately its own OPTIONAL field: a date with no time is a
  // complete answer and means 00:00 that day, which a single `datetime-local`
  // control cannot express (it reports an empty value until both halves exist).
  const timeLabel = document.createElement('label')
  timeLabel.className = 'checklist-schedule-field'
  timeLabel.append('at ')
  const timeInput = document.createElement('input')
  timeInput.type = 'time'
  timeInput.setAttribute(CHECKLIST_DUE_TIME_INPUT_ATTR, 'true')
  timeInput.setAttribute('contenteditable', 'false')
  timeInput.setAttribute('aria-label', 'Checklist due time (optional, defaults to 00:00)')
  timeInput.title = 'Optional — leave blank for 00:00'
  timeInput.className = 'checklist-due-input'
  timeLabel.appendChild(timeInput)
  panel.appendChild(timeLabel)

  const presetLabel = document.createElement('label')
  presetLabel.className = 'checklist-schedule-field'
  presetLabel.append('Repeat ')
  const preset = document.createElement('select')
  preset.setAttribute(CHECKLIST_RECURRENCE_PRESET_ATTR, 'true')
  preset.setAttribute('aria-label', 'Checklist recurrence')
  preset.className = 'checklist-recurrence-select'
  preset.append(
    option('none', 'Never'),
    option('daily', 'Daily'),
    option('weekdays', 'Weekdays'),
    option('weekly', 'Weekly'),
    option('monthly', 'Monthly'),
    option('yearly', 'Yearly'),
    option('custom', 'Custom interval'),
  )
  presetLabel.appendChild(preset)
  panel.appendChild(presetLabel)

  const custom = document.createElement('span')
  custom.setAttribute(CHECKLIST_RECURRENCE_CUSTOM_ATTR, 'true')
  custom.className = 'checklist-recurrence-custom'
  custom.hidden = true
  custom.append('Every ')
  const interval = document.createElement('input')
  interval.type = 'number'
  interval.min = '1'
  interval.max = String(CHECKLIST_RECURRENCE_MAX_INTERVAL)
  interval.step = '1'
  interval.value = '1'
  interval.setAttribute(CHECKLIST_RECURRENCE_INTERVAL_ATTR, 'true')
  interval.setAttribute('aria-label', 'Custom recurrence interval')
  interval.className = 'checklist-recurrence-interval'
  custom.appendChild(interval)
  const unit = document.createElement('select')
  unit.setAttribute(CHECKLIST_RECURRENCE_UNIT_ATTR, 'true')
  unit.setAttribute('aria-label', 'Custom recurrence unit')
  unit.className = 'checklist-recurrence-select'
  unit.append(option('day', 'days'), option('week', 'weeks'), option('month', 'months'), option('year', 'years'))
  custom.appendChild(unit)
  panel.appendChild(custom)

  const save = createButton('save-schedule', 'Save checklist schedule')
  save.className = 'checklist-due-button checklist-schedule-save'
  save.textContent = 'Save'
  panel.appendChild(save)
  const cancel = createButton('cancel-schedule', 'Cancel schedule changes')
  cancel.className = 'checklist-due-button'
  cancel.textContent = 'Cancel'
  panel.appendChild(cancel)
  const clear = createButton('clear-schedule', 'Clear due date and recurrence')
  clear.className = 'checklist-due-button checklist-due-clear'
  clear.textContent = 'Clear schedule'
  panel.appendChild(clear)

  const status = document.createElement('span')
  status.setAttribute(CHECKLIST_SCHEDULE_STATUS_ATTR, 'true')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  status.className = 'checklist-recurrence-status'
  status.hidden = true
  panel.appendChild(status)

  controls.appendChild(panel)
  shell.appendChild(controls)
  localizeSchedule(shell)
  return shell
}

export function syncChecklistDueShell(
  itemElement: HTMLElement,
  dueAt: string | undefined,
  checked: boolean,
  editable: boolean,
  recurrenceValue?: ChecklistRecurrence,
  now = Date.now(),
): HTMLSpanElement {
  const existing = itemElement.querySelector<HTMLSpanElement>(`:scope > [${CHECKLIST_DUE_SHELL_ATTR}]`)
  const shell = existing ?? createChecklistDueShell()
  localizeSchedule(shell)
  const label = shell.querySelector<HTMLElement>('[data-checklist-due-label]')
  const controls = shell.querySelector<HTMLElement>(`[${PRINT_EXCLUDE_ATTR}]`)
  const edit = shell.querySelector<HTMLButtonElement>(`[${CHECKLIST_DUE_ACTION_ATTR}="edit-schedule"]`)
  const panel = shell.querySelector<HTMLElement>(`[${CHECKLIST_SCHEDULE_PANEL_ATTR}]`)
  const input = shell.querySelector<HTMLInputElement>(`[${CHECKLIST_DUE_INPUT_ATTR}]`)
  const timeInput = shell.querySelector<HTMLInputElement>(`[${CHECKLIST_DUE_TIME_INPUT_ATTR}]`)
  const clear = shell.querySelector<HTMLButtonElement>(`[${CHECKLIST_DUE_ACTION_ATTR}="clear-schedule"]`)
  const display = dueAt ? formatChecklistDue(dueAt, checked, now, i18n.resolvedLanguage, dueDateLabels) : undefined
  const recurrence = display ? normalizeChecklistRecurrence(recurrenceValue) : undefined
  const recurrenceSummary = recurrence ? checklistRecurrenceSummary(recurrence, true) : undefined

  if (label) {
    label.textContent = display
      ? scheduleLabel('scheduleBadge', { date: display.dateLabel, status: display.relativeLabel }) +
        (recurrenceSummary ? ` · ${recurrenceSummary}` : '')
      : ''
    label.hidden = !display
    label.className = `checklist-due-label${display ? ` checklist-due-label--${display.state}` : ''}`
    label.title = display ? `${display.accessibleLabel}${recurrenceSummary ? `; ${recurrenceSummary}` : ''}` : ''
  }
  if (controls) {
    controls.hidden = !editable
  }
  if (edit) {
    // Icon-only, so the accessible name and the tooltip carry the whole meaning
    // — including, for an already-scheduled row, what the current schedule is.
    const name = display
      ? scheduleLabel('scheduleEdit', {
          summary: display.accessibleLabel + (recurrenceSummary ? `; ${recurrenceSummary}` : ''),
        })
      : scheduleLabel('scheduleAdd')
    edit.setAttribute('aria-label', name)
    edit.title = name
    // Scheduled rows get an accent (filled) icon variant; the persistent date
    // label beside it already makes them findable without hovering each row.
    edit.setAttribute('data-checklist-due-state', display ? 'scheduled' : 'empty')
  }
  if (clear) {
    clear.hidden = !display
  }

  if (panel?.hidden) {
    const local = splitChecklistDueLocalInput(dueAt ? checklistDueAtToLocalInput(dueAt) : '')
    if (input) {
      input.value = local.date
    }
    if (timeInput) {
      timeInput.value = local.time
    }
    const preset = panel.querySelector<HTMLSelectElement>(`[${CHECKLIST_RECURRENCE_PRESET_ATTR}]`)
    const interval = panel.querySelector<HTMLInputElement>(`[${CHECKLIST_RECURRENCE_INTERVAL_ATTR}]`)
    const unit = panel.querySelector<HTMLSelectElement>(`[${CHECKLIST_RECURRENCE_UNIT_ATTR}]`)
    if (preset) {
      preset.value = recurrence?.frequency ?? 'none'
    }
    if (interval) {
      interval.value = recurrence?.frequency === 'custom' ? String(recurrence.interval) : '1'
    }
    if (unit) {
      unit.value = recurrence?.frequency === 'custom' ? recurrence.unit : 'day'
    }
    syncChecklistRecurrenceCustomVisibility(shell)
  }

  // Lexical can replace a text DOM wrapper when its format changes, inserting
  // that managed node after our existing imperative controls. Keep the same
  // shell (including its open inputs) anchored after inline content each time.
  const nestedList = Array.from(itemElement.children).find((child) => child.tagName === 'UL' || child.tagName === 'OL')
  if (shell.parentElement !== itemElement || shell.nextSibling !== (nestedList ?? null)) {
    itemElement.insertBefore(shell, nestedList ?? null)
  }
  // This runs on every editor update AND on the due-date interval tick, so it
  // must re-derive the reveal state rather than reset it — otherwise the
  // affordance would blink off the active row once a second.
  setChecklistDueShellRevealed(shell, shouldRevealShell(itemElement, shell))
  return shell
}

/**
 * Show or hide the per-row schedule affordance WITHOUT changing layout: the
 * button keeps its box (CSS uses visibility/opacity, never display), so rows do
 * not jump as the caret moves between them. Hiding it does remove it from the
 * accessibility tree and the tab order, so it is genuinely absent for keyboard
 * and screen-reader users on rows they are not on.
 */
export function setChecklistDueShellRevealed(shell: HTMLElement, revealed: boolean): void {
  shell.setAttribute(CHECKLIST_DUE_REVEAL_ATTR, revealed ? 'active' : 'inactive')
  const button = shell.querySelector<HTMLButtonElement>(`[${CHECKLIST_DUE_ACTION_ATTR}="edit-schedule"]`)
  if (!button) {
    return
  }
  if (revealed) {
    button.removeAttribute('aria-hidden')
    button.removeAttribute('tabindex')
  } else {
    button.setAttribute('aria-hidden', 'true')
    button.setAttribute('tabindex', '-1')
  }
}

/** True when this row should show its affordance: it is active, or pinned open. */
function shouldRevealShell(itemElement: HTMLElement | null, shell: HTMLElement): boolean {
  return (
    itemElement?.getAttribute(CHECKLIST_ACTIVE_ITEM_ATTR) === 'true' ||
    shell.getAttribute(CHECKLIST_SCHEDULE_OPEN_ATTR) === 'true'
  )
}

/**
 * Mark exactly one checklist row inside `root` as the active one and re-derive
 * every shell's reveal state from it. Passing null clears the marker (the caret
 * left every checklist), which still leaves an open schedule panel revealed.
 */
export function setActiveChecklistItemElement(root: HTMLElement, itemElement: HTMLElement | null): void {
  for (const previous of Array.from(root.querySelectorAll<HTMLElement>(`[${CHECKLIST_ACTIVE_ITEM_ATTR}]`))) {
    if (previous !== itemElement) {
      previous.removeAttribute(CHECKLIST_ACTIVE_ITEM_ATTR)
    }
  }
  itemElement?.setAttribute(CHECKLIST_ACTIVE_ITEM_ATTR, 'true')

  for (const shell of Array.from(root.querySelectorAll<HTMLElement>(`[${CHECKLIST_DUE_SHELL_ATTR}]`))) {
    setChecklistDueShellRevealed(shell, shouldRevealShell(shell.parentElement, shell))
  }
}

export function setChecklistSchedulePanelOpen(shell: HTMLElement, open: boolean): void {
  const panel = shell.querySelector<HTMLElement>(`[${CHECKLIST_SCHEDULE_PANEL_ATTR}]`)
  const button = shell.querySelector<HTMLButtonElement>(`[${CHECKLIST_DUE_ACTION_ATTR}="edit-schedule"]`)
  if (panel) {
    panel.hidden = !open
  }
  if (button) {
    button.hidden = open
  }
  button?.setAttribute('aria-expanded', String(open))
  // An open panel pins the row revealed, so clicking the icon with the mouse
  // (which deliberately does not move the caret) cannot make the dialog's own
  // container disappear mid-edit.
  if (open) {
    shell.setAttribute(CHECKLIST_SCHEDULE_OPEN_ATTR, 'true')
  } else {
    shell.removeAttribute(CHECKLIST_SCHEDULE_OPEN_ATTR)
  }
  setChecklistDueShellRevealed(shell, shouldRevealShell(shell.parentElement, shell))
}

export function setChecklistScheduleStatus(shell: HTMLElement, message?: string): void {
  const status = shell.querySelector<HTMLElement>(`[${CHECKLIST_SCHEDULE_STATUS_ATTR}]`)
  if (!status) {
    return
  }
  status.textContent = message ?? ''
  status.hidden = !message
}

export function syncChecklistRecurrenceCustomVisibility(shell: HTMLElement): void {
  const preset = shell.querySelector<HTMLSelectElement>(`[${CHECKLIST_RECURRENCE_PRESET_ATTR}]`)
  const custom = shell.querySelector<HTMLElement>(`[${CHECKLIST_RECURRENCE_CUSTOM_ATTR}]`)
  if (custom) {
    custom.hidden = preset?.value !== 'custom'
  }
}

export type ChecklistRecurrenceControlResult =
  { ok: true; choice?: ChecklistRecurrenceChoice } | { ok: false; reason: string }

export function readChecklistRecurrenceControl(shell: HTMLElement): ChecklistRecurrenceControlResult {
  const preset = shell.querySelector<HTMLSelectElement>(`[${CHECKLIST_RECURRENCE_PRESET_ATTR}]`)?.value
  if (preset === 'none') {
    return { ok: true }
  }
  if (['daily', 'weekdays', 'weekly', 'monthly', 'yearly'].includes(String(preset))) {
    return { ok: true, choice: preset as Exclude<ChecklistRecurrence['frequency'], 'custom'> }
  }
  if (preset !== 'custom') {
    return { ok: false, reason: 'Choose a recurrence option.' }
  }
  const interval = Number(shell.querySelector<HTMLInputElement>(`[${CHECKLIST_RECURRENCE_INTERVAL_ATTR}]`)?.value)
  const unit = shell.querySelector<HTMLSelectElement>(`[${CHECKLIST_RECURRENCE_UNIT_ATTR}]`)?.value
  if (!Number.isInteger(interval) || interval < 1 || interval > CHECKLIST_RECURRENCE_MAX_INTERVAL) {
    return { ok: false, reason: `Enter an interval from 1 to ${CHECKLIST_RECURRENCE_MAX_INTERVAL}.` }
  }
  if (!['day', 'week', 'month', 'year'].includes(String(unit))) {
    return { ok: false, reason: 'Choose days, weeks, months, or years.' }
  }
  return { ok: true, choice: { frequency: 'custom', interval, unit: unit as ChecklistRecurrenceUnit } }
}

export type ChecklistScheduleControlResult =
  { ok: true; dueAt: string; recurrenceChoice?: ChecklistRecurrenceChoice } | { ok: false; reason: string }

export function readChecklistScheduleControl(
  shell: HTMLElement,
  expectedDueAt?: string,
): ChecklistScheduleControlResult {
  const localDate = shell.querySelector<HTMLInputElement>(`[${CHECKLIST_DUE_INPUT_ATTR}]`)?.value ?? ''
  const localTime = shell.querySelector<HTMLInputElement>(`[${CHECKLIST_DUE_TIME_INPUT_ATTR}]`)?.value ?? ''
  const dueAt = resolveChecklistDueAtLocalInput(composeChecklistDueLocalInput(localDate, localTime), expectedDueAt)
  if (!dueAt) {
    return { ok: false, reason: 'Choose a valid due date. Leave the time blank for 00:00.' }
  }
  const recurrence = readChecklistRecurrenceControl(shell)
  return recurrence.ok ? { ok: true, dueAt, recurrenceChoice: recurrence.choice } : recurrence
}

export function removeChecklistDueShell(itemElement: HTMLElement): void {
  itemElement.querySelector(`:scope > [${CHECKLIST_DUE_SHELL_ATTR}]`)?.remove()
}
