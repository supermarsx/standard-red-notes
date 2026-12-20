import { formatUtcReminderTimestamp, type EmailLocale } from '@standardrednotes/domain-core'

const english = {
  subject: 'Reminder: {{message}}',
  due: 'This reminder was due {{date}}.',
  notice:
    'You are receiving this because you opted this reminder into email delivery in Standard Red Notes. ' +
    'You can manage or cancel email reminders in Preferences.',
}

const ACCOUNT_REMINDER_COPY = {
  'en-US': english,
  'en-GB': english,
  ar: {
    subject: 'تذكير: {{message}}',
    due: 'كان موعد هذا التذكير في {{date}}.',
    notice:
      'تصلك هذه الرسالة لأنك اخترت إرسال هذا التذكير عبر البريد الإلكتروني في Standard Red Notes. يمكنك إدارة تذكيرات البريد الإلكتروني أو إلغاؤها من التفضيلات.',
  },
  de: {
    subject: 'Erinnerung: {{message}}',
    due: 'Diese Erinnerung war am {{date}} fällig.',
    notice:
      'Sie erhalten diese E-Mail, weil Sie für diese Erinnerung in Standard Red Notes den E-Mail-Versand aktiviert haben. In den Einstellungen können Sie E-Mail-Erinnerungen verwalten oder abbrechen.',
  },
  es: {
    subject: 'Recordatorio: {{message}}',
    due: 'Este recordatorio estaba programado para el {{date}}.',
    notice:
      'Recibes este mensaje porque activaste el envío por correo de este recordatorio en Standard Red Notes. Puedes gestionar o cancelar los recordatorios por correo en Preferencias.',
  },
  fr: {
    subject: 'Rappel : {{message}}',
    due: 'Ce rappel était prévu le {{date}}.',
    notice:
      'Vous recevez ce message parce que vous avez activé l’envoi de ce rappel par courriel dans Standard Red Notes. Vous pouvez gérer ou annuler vos rappels par courriel dans les préférences.',
  },
  it: {
    subject: 'Promemoria: {{message}}',
    due: 'Questo promemoria era programmato per il {{date}}.',
    notice:
      'Ricevi questo messaggio perché hai attivato l’invio di questo promemoria via email in Standard Red Notes. Puoi gestire o annullare i promemoria via email nelle Preferenze.',
  },
  ja: {
    subject: 'リマインダー：{{message}}',
    due: 'このリマインダーの予定日時は{{date}}でした。',
    notice:
      'Standard Red Notes でこのリマインダーのメール配信を有効にしたため、このメールが送信されました。メールでのリマインダーは環境設定で管理またはキャンセルできます。',
  },
  ko: {
    subject: '알림: {{message}}',
    due: '이 알림의 예정 시각은 {{date}}입니다.',
    notice:
      'Standard Red Notes에서 이 알림을 이메일로 받도록 설정하여 이 메시지가 전송되었습니다. 환경설정에서 이메일 알림을 관리하거나 취소할 수 있습니다.',
  },
  nl: {
    subject: 'Herinnering: {{message}}',
    due: 'Deze herinnering stond gepland voor {{date}}.',
    notice:
      'Je ontvangt dit bericht omdat je deze herinnering in Standard Red Notes per e-mail wilde ontvangen. In Voorkeuren kun je e-mailherinneringen beheren of annuleren.',
  },
  pl: {
    subject: 'Przypomnienie: {{message}}',
    due: 'To przypomnienie zaplanowano na {{date}}.',
    notice:
      'Otrzymujesz tę wiadomość, ponieważ w Standard Red Notes włączono wysyłanie tego przypomnienia e-mailem. Przypomnieniami e-mail można zarządzać w preferencjach, gdzie można je również anulować.',
  },
  'pt-BR': {
    subject: 'Lembrete: {{message}}',
    due: 'Este lembrete estava agendado para {{date}}.',
    notice:
      'Você recebeu esta mensagem porque ativou o envio deste lembrete por e-mail no Standard Red Notes. Você pode gerenciar ou cancelar lembretes por e-mail em Preferências.',
  },
  'pt-PT': {
    subject: 'Lembrete: {{message}}',
    due: 'Este lembrete estava agendado para {{date}}.',
    notice:
      'Recebeu esta mensagem porque ativou o envio deste lembrete por correio eletrónico no Standard Red Notes. Pode gerir ou cancelar os lembretes por correio eletrónico nas Preferências.',
  },
  ru: {
    subject: 'Напоминание: {{message}}',
    due: 'Это напоминание было запланировано на {{date}}.',
    notice:
      'Вы получили это письмо, потому что включили отправку этого напоминания по электронной почте в Standard Red Notes. Управлять почтовыми напоминаниями и отменять их можно в настройках.',
  },
  tr: {
    subject: 'Hatırlatıcı: {{message}}',
    due: 'Bu hatırlatıcı {{date}} için planlanmıştı.',
    notice:
      'Standard Red Notes’ta bu hatırlatıcının e-postayla gönderilmesini etkinleştirdiğiniz için bu iletiyi aldınız. E-posta hatırlatıcılarını Tercihler bölümünden yönetebilir veya iptal edebilirsiniz.',
  },
  uk: {
    subject: 'Нагадування: {{message}}',
    due: 'Це нагадування було заплановано на {{date}}.',
    notice:
      'Ви отримали цей лист, тому що ввімкнули надсилання цього нагадування електронною поштою в Standard Red Notes. Керувати поштовими нагадуваннями та скасовувати їх можна в налаштуваннях.',
  },
  'zh-CN': {
    subject: '提醒：{{message}}',
    due: '此提醒原定于 {{date}} 触发。',
    notice:
      '您收到此邮件，是因为您在 Standard Red Notes 中启用了此提醒的邮件发送功能。您可以在偏好设置中管理或取消邮件提醒。',
  },
} satisfies Record<EmailLocale, typeof english>

export type AccountReminderLocale = keyof typeof ACCOUNT_REMINDER_COPY

export function isAccountReminderLocale(value: unknown): value is AccountReminderLocale {
  return typeof value === 'string' && Object.hasOwn(ACCOUNT_REMINDER_COPY, value)
}

export function formatAccountReminderEmail(
  message: string,
  dueAt: number,
  locale: AccountReminderLocale = 'en-US',
): { subject: string; body: string } {
  const copy = ACCOUNT_REMINDER_COPY[locale]
  const timestamp = formatUtcReminderTimestamp(dueAt, locale)
  const paragraphs = [message]
  if (timestamp) {
    paragraphs.push(copy.due.replace('{{date}}', () => timestamp))
  }
  paragraphs.push(copy.notice)
  return {
    subject: copy.subject.replace('{{message}}', () => message.replace(/[\r\n]+/g, ' ')),
    body: paragraphs.join('\n\n'),
  }
}
