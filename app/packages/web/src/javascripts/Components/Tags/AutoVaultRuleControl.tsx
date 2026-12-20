import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import type { SNFolder, SNTag } from '@standardrednotes/snjs'
import { useApplication } from '../ApplicationProvider'
import Button from '../Button/Button'

export default observer(function AutoVaultRuleControl({
  source,
  kind,
}: {
  source: SNTag | SNFolder
  kind: 'tag' | 'folder'
}) {
  const { t } = useTranslation('notes')
  const application = useApplication()
  const service = application.autoVaultRulesService
  const current = service.rules.find((rule) => rule.kind === kind && rule.sourceUuid === source.uuid)?.vaultUuid ?? ''
  const [selected, setSelected] = useState(current)
  useEffect(() => setSelected(current), [source.uuid, current])
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<'save' | 'remove'>()
  const vaults = application.vaults.getVaults()
  const target = vaults.find((vault) => vault.uuid === selected)
  const preview = selected ? service.previewRule(kind, source.uuid, selected) : undefined
  const save = async () => {
    setSaving(true)
    setFailed(undefined)
    try {
      await service.setRule(kind, source.uuid, selected || undefined)
    } catch {
      setFailed(selected ? 'save' : 'remove')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="border-border my-2 border-y px-4 py-3 text-sm">
      <label className="font-semibold">
        {t('automaticVault')}
        <select
          aria-label={t('automaticVaultLabel')}
          className="border-border bg-default mt-2 w-full rounded border p-2"
          value={selected}
          disabled={saving}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">{t('noAutomaticVault')}</option>
          {vaults.map((vault) => (
            <option key={vault.uuid} value={vault.uuid}>
              {vault.isSharedVaultListing() ? t('sharedVaultOption', { name: vault.name }) : vault.name}
            </option>
          ))}
        </select>
      </label>
      {preview && (
        <p className="mt-2 text-xs">
          {t('matchesVaultRule', { count: preview.notes })}{' '}
          {preview.conflicts > 0 && t('conflictingVaultRules', { count: preview.conflicts })}
        </p>
      )}
      <p className="text-neutral mt-2 text-xs">
        {t(kind === 'tag' ? 'topicVaultScope' : 'folderVaultScope')} {t('vaultRuleRemoval')}
      </p>
      {target?.isSharedVaultListing() && <p className="text-warning mt-2 text-xs">{t('sharedVaultWarning')}</p>}
      <Button
        className="mt-2"
        label={saving ? t('autoVaultRulesSaving') : t(selected ? 'saveVaultRule' : 'removeVaultRule')}
        aria-busy={saving}
        disabled={saving || selected === current}
        onClick={() => void save()}
      />
      {failed && (
        <p role="alert" className="text-danger mt-2">
          {t(failed === 'remove' ? 'autoVaultRulesRemoveFailed' : 'vaultRuleSaveFailed')}
        </p>
      )}
      <button className="text-info mt-2 block" onClick={() => application.openPreferences('vaults')}>
        {t('reviewVaultRules')}
      </button>
    </div>
  )
})
