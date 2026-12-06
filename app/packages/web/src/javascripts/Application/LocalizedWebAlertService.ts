import { WebAlertService } from '@standardnotes/ui-services'
import i18n from '@/Internationalization/i18n'

export class LocalizedWebAlertService extends WebAlertService {
  override confirmUnsyncedSignOut(count: number): Promise<boolean> {
    return this.confirm(
      i18n.t('settings:workspaceRemovalUnsynced', { count }),
      i18n.t('account:signOut'),
      i18n.t('account:signOut'),
    )
  }

  override notifySessionRevoked(): Promise<void> {
    return this.alert(i18n.t('settings:sessionRevokedNotice'))
  }
}
