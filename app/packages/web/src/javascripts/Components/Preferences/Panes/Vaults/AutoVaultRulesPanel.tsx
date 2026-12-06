import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import { Title, Text } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'

type RuleAction = 'retry' | 'remove'

export default observer(function AutoVaultRulesPanel() {
  const application = useApplication()
  const service = application.autoVaultRulesService
  const { t, i18n } = useTranslation('notes')
  const [pending, setPending] = useState<RuleAction>()
  const [failed, setFailed] = useState<RuleAction>()
  const run = async (action: RuleAction, operation: () => Promise<void>) => {
    if (pending) {
      return
    }
    setPending(action)
    setFailed(undefined)
    try {
      await operation()
    } catch {
      setFailed(action)
    } finally {
      setPending(undefined)
    }
  }
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('autoVaultRulesTitle')}</Title>
        <Text>{t('autoVaultRulesDescription')}</Text>
        {service.rules.length === 0 && <p className="mt-2">{t('autoVaultRulesEmpty')}</p>}
        <ul className="divide-border mt-2 divide-y">
          {service.rules.map((rule) => {
            const source = application.items.findItem(rule.sourceUuid) as { title?: string } | undefined
            const vault = application.vaults.getVaults().find((candidate) => candidate.uuid === rule.vaultUuid)
            const vaultName = vault?.name || t('autoVaultRulesUnavailableVault')
            return (
              <li key={`${rule.kind}:${rule.sourceUuid}`} className="py-2">
                <p>
                  <bdi>
                    {source?.title ||
                      t(rule.kind === 'tag' ? 'autoVaultRulesUnavailableTopic' : 'autoVaultRulesUnavailableFolder')}
                  </bdi>{' '}
                  {i18n.dir() === 'rtl' ? '←' : '→'}{' '}
                  <bdi>{vault?.isSharedVaultListing() ? t('sharedVaultOption', { name: vaultName }) : vaultName}</bdi>
                </p>
                <Button
                  small
                  label={t('removeVaultRule')}
                  disabled={Boolean(pending)}
                  onClick={() => void run('remove', () => service.setRule(rule.kind, rule.sourceUuid))}
                />
              </li>
            )
          })}
        </ul>
        {service.problems.length > 0 && (
          <div role="status" className="mt-3">
            <p>{t('autoVaultRulesProblems', { count: service.problems.length })}</p>
            <ul>
              {[...new Set(service.problems.map((problem) => problem.reason))].map((reason) => (
                <li key={reason}>{t(`autoVaultRulesProblem_${reason}`)}</li>
              ))}
            </ul>
          </div>
        )}
        {failed && (
          <p role="alert">{t(failed === 'retry' ? 'autoVaultRulesRetryFailed' : 'autoVaultRulesRemoveFailed')}</p>
        )}
        <div className="mt-3 flex gap-3">
          <Button
            label={t(pending === 'retry' ? 'autoVaultRulesRetrying' : 'autoVaultRulesRetry')}
            aria-busy={pending === 'retry'}
            disabled={Boolean(pending) || !service.rules.length}
            onClick={() => void run('retry', () => service.applyRules())}
          />
          <Button label={t('autoVaultRulesReviewSync')} onClick={() => application.openPreferences('sync')} />
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
})
