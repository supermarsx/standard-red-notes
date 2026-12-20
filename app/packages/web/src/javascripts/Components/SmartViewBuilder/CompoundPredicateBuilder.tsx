import { useTranslation } from 'react-i18next'
import { PredicateCompoundOperator, PredicateJsonForm, PredicateOperator } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import Button from '../Button/Button'
import Icon from '../Icon/Icon'
import { CompoundPredicateBuilderController } from './CompoundPredicateBuilderController'
import { PredicateKeypath, PredicateKeypathTypes, predicateFieldLabelKeys } from './PredicateKeypaths'
import PredicateValue from './PredicateValue'
import {
  booleanValueIsTrue,
  dateModeFromPredicate,
  DateMode,
  friendlyOperatorsForType,
  getFieldDescriptionKey,
  getFieldGroups,
  isRelativeDateValue,
  predicatePartsForDateMode,
  RelativeDateOptions,
  DEFAULT_RELATIVE_DATE_VALUE,
} from './friendlyPredicate'

type Props = {
  controller: CompoundPredicateBuilderController
}

const selectClasses =
  'rounded border border-border bg-default px-2 py-1.5 focus:outline focus:outline-1 focus:outline-info'

const FieldSelect = ({
  value,
  onChange,
}: {
  value: PredicateKeypath
  onChange: (keypath: PredicateKeypath) => void
}) => {
  const { t } = useTranslation('notes')
  return (
    <select
      className={`flex-grow ${selectClasses}`}
      aria-label={t('smartViewField')}
      value={value}
      onChange={(event) => {
        onChange(event.target.value as PredicateKeypath)
      }}
    >
      {getFieldGroups().map((group) => (
        <optgroup key={group.labelKey} label={t(group.labelKey)}>
          {group.fields.map((field) => (
            <option key={field.keypath} value={field.keypath}>
              {t(field.labelKey)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

/** Yes/No segmented control for boolean fields, e.g. "Is pinned  [Yes|No]". */
const BooleanStatement = ({
  keypath,
  value,
  onChange,
}: {
  keypath: PredicateKeypath
  value: boolean
  onChange: (next: boolean) => void
}) => {
  const { t } = useTranslation('notes')
  const label = t(predicateFieldLabelKeys[keypath])
  return (
    <div className="flex flex-grow items-center gap-2.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="border-border inline-flex overflow-hidden rounded border" role="group" aria-label={label}>
        {[
          { label: t('common:yes'), on: true },
          { label: t('common:no'), on: false },
        ].map((option) => {
          const selected = value === option.on
          return (
            <button
              key={option.on ? 'yes' : 'no'}
              type="button"
              aria-pressed={selected}
              className={`px-3 py-1 text-sm focus:outline-none ${
                selected ? 'bg-info text-info-contrast' : 'bg-default hover:bg-contrast'
              }`}
              onClick={() => {
                onChange(option.on)
              }}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const DateCondition = ({
  operator,
  value,
  onChange,
}: {
  operator: PredicateOperator
  value: PredicateJsonForm['value']
  onChange: (parts: { operator: PredicateOperator; value: string }) => void
}) => {
  const { t, i18n } = useTranslation('notes')
  const mode = dateModeFromPredicate(operator, value)
  const stringValue = typeof value === 'string' ? value : ''

  return (
    <div className="flex flex-grow flex-col gap-2 md:flex-row md:items-center">
      <select
        className={selectClasses}
        aria-label={t('smartViewDateComparison')}
        value={mode}
        onChange={(event) => {
          onChange(predicatePartsForDateMode(event.target.value as DateMode))
        }}
      >
        <option value="inLast">{t('smartViewInLast')}</option>
        <option value="after">{t('smartViewAfter')}</option>
        <option value="before">{t('smartViewBefore')}</option>
      </select>

      {mode === 'inLast' ? (
        <select
          className={`flex-grow ${selectClasses}`}
          aria-label={t('smartViewRange')}
          value={isRelativeDateValue(value) ? stringValue : DEFAULT_RELATIVE_DATE_VALUE}
          onChange={(event) => {
            onChange({ operator: '>', value: event.target.value })
          }}
        >
          {RelativeDateOptions.map((option) => (
            <option key={option.id} value={option.value}>
              {t(option.labelKey, { days: option.days?.toLocaleString(i18n.language) })}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="date"
          className={`flex-grow ${selectClasses}`}
          aria-label={t('editor:dataTableDate')}
          value={isRelativeDateValue(value) ? '' : stringValue}
          onChange={(event) => {
            onChange({ operator: mode === 'before' ? '<' : '>', value: event.target.value })
          }}
        />
      )}
    </div>
  )
}

const CompoundPredicateBuilder = ({ controller }: Props) => {
  const { t } = useTranslation('notes')
  const { operator, setOperator, predicates, setPredicate, changePredicateKeypath, addPredicate, removePredicate } =
    controller

  return (
    <>
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="predicate"
            value="and"
            checked={operator === 'and'}
            onChange={(event) => {
              setOperator(event.target.value as PredicateCompoundOperator)
            }}
          />
          {t('smartViewAll')}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="predicate"
            value="or"
            checked={operator === 'or'}
            onChange={(event) => {
              setOperator(event.target.value as PredicateCompoundOperator)
            }}
          />
          {t('smartViewAny')}
        </label>
      </div>

      {predicates.map((predicate, index) => {
        const keypath = predicate.keypath as PredicateKeypath
        const type = PredicateKeypathTypes[keypath]

        return (
          <div className="flex flex-col gap-1" key={index}>
            <div className="flex w-full flex-col gap-2 md:flex-row md:items-center">
              {index !== 0 && (
                <div className="text-passive-1 mr-2 text-sm font-semibold">
                  {t(operator === 'and' ? 'smartViewAnd' : 'smartViewOr')}
                </div>
              )}

              <FieldSelect
                value={keypath}
                onChange={(newKeypath) => {
                  changePredicateKeypath(index, newKeypath)
                }}
              />

              {type === 'boolean' ? (
                <BooleanStatement
                  keypath={keypath}
                  value={booleanValueIsTrue(predicate.value)}
                  onChange={(next) => {
                    setPredicate(index, { operator: '=', value: next })
                  }}
                />
              ) : type === 'date' ? (
                <DateCondition
                  operator={predicate.operator}
                  value={predicate.value}
                  onChange={(parts) => {
                    setPredicate(index, parts)
                  }}
                />
              ) : (
                <>
                  <select
                    className={selectClasses}
                    aria-label={t('smartViewCondition')}
                    value={predicate.operator}
                    onChange={(event) => {
                      setPredicate(index, { operator: event.target.value as PredicateOperator })
                    }}
                  >
                    {friendlyOperatorsForType(type).map((friendly) => (
                      <option
                        key={friendly.operator}
                        value={friendly.operator}
                        title={friendly.operator === 'matches' ? t(friendly.labelKey) : undefined}
                      >
                        {t(friendly.labelKey)}
                      </option>
                    ))}
                  </select>
                  <PredicateValue
                    keypath={keypath}
                    value={typeof predicate.value !== 'string' ? JSON.stringify(predicate.value) : predicate.value}
                    setValue={(value: string) => {
                      setPredicate(index, { value })
                    }}
                  />
                </>
              )}

              {index !== 0 && (
                <button
                  className="border-border text-danger rounded border p-1"
                  aria-label={t('smartViewRemove')}
                  onClick={() => {
                    removePredicate(index)
                  }}
                >
                  <Icon type="trash" />
                </button>
              )}
            </div>

            {type !== undefined && <div className="text-passive-1 text-xs">{t(getFieldDescriptionKey(keypath))}</div>}

            {index === predicates.length - 1 && (
              <Button
                className="mt-1 flex items-center gap-2"
                onClick={() => {
                  addPredicate()
                }}
              >
                {t('smartViewAdd')}
              </Button>
            )}
          </div>
        )
      })}
    </>
  )
}

export default observer(CompoundPredicateBuilder)
