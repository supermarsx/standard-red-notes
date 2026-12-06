import { TFunction } from 'i18next'

import {
  ColumnFilter,
  ColumnType,
  conditionIsActive,
  FilterDiagnostic,
  FilterOperator,
  FilterSummary,
  MAX_CONDITIONS_PER_COLUMN,
  operatorArity,
} from './tableFilterModel'

export const columnTypeLabels = {
  text: 'tableFilterText',
  number: 'tableFilterNumber',
  currency: 'tableFilterCurrency',
  date: 'tableFilterDate',
  boolean: 'tableFilterBoolean',
} as const satisfies Record<ColumnType, string>

const operatorLabels = {
  contains: 'baseContains',
  notContains: 'baseNotContains',
  equals: 'baseEquals',
  notEquals: 'baseNotEquals',
  startsWith: 'tableFilterStartsWith',
  endsWith: 'tableFilterEndsWith',
  eq: 'tableFilterEq',
  neq: 'tableFilterNeq',
  lt: 'tableFilterLt',
  lte: 'tableFilterLte',
  gt: 'tableFilterGt',
  gte: 'tableFilterGte',
  between: 'tableFilterBetween',
  isTrue: 'baseTrue',
  isFalse: 'baseFalse',
  isEmpty: 'baseEmpty',
  isNotEmpty: 'baseNotEmpty',
} as const satisfies Record<FilterOperator, string>

const dateOperatorLabels: Partial<Record<FilterOperator, string>> = {
  eq: 'tableFilterDateEq',
  neq: 'tableFilterDateNeq',
  lt: 'tableFilterDateLt',
  lte: 'tableFilterDateLte',
  gt: 'tableFilterDateGt',
  gte: 'tableFilterDateGte',
}

const diagnosticLabels = {
  badState: 'tableFilterBadState',
  badList: 'tableFilterBadList',
  badColumn: 'tableFilterBadColumn',
  missingColumn: 'tableFilterMissingColumn',
  duplicateColumn: 'tableFilterDuplicateColumn',
  noConditions: 'tableFilterNoConditions',
  badCondition: 'tableFilterBadCondition',
  noReadableConditions: 'tableFilterNoReadableConditions',
} as const

export const filterDiagnosticText = (t: TFunction<'editor'>, diagnostic: FilterDiagnostic): string => {
  switch (diagnostic.kind) {
    case 'unknownOperator':
      return t('tableFilterUnknownOperator', { operator: diagnostic.operator })
    case 'tooManyConditions':
      return t('tableFilterTooManyConditions', { limit: MAX_CONDITIONS_PER_COLUMN })
    default:
      return t(diagnosticLabels[diagnostic.kind])
  }
}

export const filterColumnLabel = (t: TFunction<'editor'>, index: number, header: string) =>
  header || t('tableFilterColumn', { index: index + 1 })

export const operatorLabel = (t: TFunction<'editor'>, operator: FilterOperator, type: ColumnType): string =>
  t((type === 'date' ? dateOperatorLabels[operator] : undefined) ?? operatorLabels[operator])

export const filterIndicatorText = (t: TFunction<'editor'>, summary: FilterSummary): string => {
  const { shown, total, hidden, activeColumnCount: active } = summary
  const lines = [t('tableFilterScreenStatus', { shown, total, hidden, active })]
  if (summary.unreadableCount > 0) {
    lines.push(t('tableFilterUnreadableCount', { count: summary.unreadableCount }))
  }
  if (summary.staleColumnCount > 0) {
    lines.push(t('tableFilterStaleCount', { count: summary.staleColumnCount }))
  }
  return lines.join(' ')
}

export const filterPrintNoticeText = (t: TFunction<'editor'>, summary: FilterSummary): string =>
  t('tableFilterPrintStatus', { total: summary.total, active: summary.activeColumnCount })

export const describeConditionsForLabel = (t: TFunction<'editor'>, filter: ColumnFilter, type: ColumnType): string => {
  const active = filter.conditions.filter((condition) => conditionIsActive(condition, type))
  if (active.length === 0) {
    return t('tableFilterNoFilter')
  }
  const joiner = t(filter.combinator === 'any' ? 'tableFilterOr' : 'tableFilterAnd')
  return active
    .map((condition) => {
      const operator = operatorLabel(t, condition.operator, type)
      const arity = operatorArity(condition.operator)
      if (arity === 0) {
        return operator
      }
      if (arity === 2) {
        return t('tableFilterTwoValues', { operator, value: condition.value, value2: condition.value2 })
      }
      return t('tableFilterOneValue', { operator, value: condition.value })
    })
    .join(' ' + joiner + ' ')
}
