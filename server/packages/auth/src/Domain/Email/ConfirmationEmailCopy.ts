import type { EmailLocale } from '@standardrednotes/domain-core'

import {
  CONFIRMATION_URL_PLACEHOLDER,
  DEFAULT_EMAIL_CONFIRMATION_BODY,
  DEFAULT_EMAIL_CONFIRMATION_SUBJECT,
  RegistrationConfig,
  renderConfirmationEmailBody,
} from '../Registration/RegistrationConfig'

type ConfirmationCopy = { subject: string; intro: string; expiry: string }

const COPY = {
  ar: {
    subject: 'أكّد عنوان بريدك الإلكتروني',
    intro: 'مرحبًا! يرجى تأكيد عنوان بريدك الإلكتروني بفتح الرابط أدناه.',
    expiry: 'تنتهي صلاحية هذا الرابط بعد {{hours}} ساعة. إذا لم تنشئ هذا الحساب، يمكنك تجاهل هذه الرسالة.',
  },
  de: {
    subject: 'Bestätigen Sie Ihre E-Mail-Adresse',
    intro: 'Willkommen! Öffnen Sie den folgenden Link, um Ihre E-Mail-Adresse zu bestätigen.',
    expiry:
      'Dieser Link läuft in {{hours}} Stunden ab. Falls Sie dieses Konto nicht erstellt haben, können Sie diese E-Mail ignorieren.',
  },
  es: {
    subject: 'Confirma tu dirección de correo electrónico',
    intro: '¡Te damos la bienvenida! Abre el siguiente enlace para confirmar tu dirección de correo electrónico.',
    expiry: 'Este enlace caduca en {{hours}} horas. Si no has creado esta cuenta, puedes ignorar este mensaje.',
  },
  fr: {
    subject: 'Confirmez votre adresse courriel',
    intro: 'Bienvenue ! Ouvrez le lien ci-dessous pour confirmer votre adresse courriel.',
    expiry: 'Ce lien expire dans {{hours}} heures. Si vous n’avez pas créé ce compte, vous pouvez ignorer ce courriel.',
  },
  it: {
    subject: 'Conferma il tuo indirizzo email',
    intro: 'Ti diamo il benvenuto! Apri il link qui sotto per confermare il tuo indirizzo email.',
    expiry: 'Questo link scade tra {{hours}} ore. Se non hai creato questo account, puoi ignorare questa email.',
  },
  ja: {
    subject: 'メールアドレスを確認してください',
    intro: 'ようこそ！ 下のリンクを開いてメールアドレスを確認してください。',
    expiry:
      'このリンクは{{hours}}時間後に期限切れになります。このアカウントを作成していない場合は、このメールを無視してください。',
  },
  ko: {
    subject: '이메일 주소를 확인해 주세요',
    intro: '환영합니다! 아래 링크를 열어 이메일 주소를 확인해 주세요.',
    expiry: '이 링크는 {{hours}}시간 후에 만료됩니다. 이 계정을 만들지 않았다면 이 이메일을 무시해도 됩니다.',
  },
  nl: {
    subject: 'Bevestig je e-mailadres',
    intro: 'Welkom! Open de onderstaande link om je e-mailadres te bevestigen.',
    expiry:
      'Deze link verloopt over {{hours}} uur. Als je dit account niet hebt aangemaakt, kun je deze e-mail negeren.',
  },
  pl: {
    subject: 'Potwierdź swój adres e-mail',
    intro: 'Witaj! Otwórz poniższy link, aby potwierdzić swój adres e-mail.',
    expiry:
      'Ten link wygaśnie za {{hours}} godziny. Jeśli to konto nie zostało utworzone przez Ciebie, możesz zignorować tę wiadomość.',
  },
  'pt-BR': {
    subject: 'Confirme seu endereço de e-mail',
    intro: 'Boas-vindas! Abra o link abaixo para confirmar seu endereço de e-mail.',
    expiry: 'Este link expira em {{hours}} horas. Se você não criou esta conta, ignore este e-mail.',
  },
  'pt-PT': {
    subject: 'Confirme o seu endereço de correio eletrónico',
    intro: 'Damos-lhe as boas-vindas! Abra a ligação abaixo para confirmar o seu endereço de correio eletrónico.',
    expiry: 'Esta ligação expira em {{hours}} horas. Se não criou esta conta, pode ignorar esta mensagem.',
  },
  ru: {
    subject: 'Подтвердите адрес электронной почты',
    intro: 'Добро пожаловать! Откройте ссылку ниже, чтобы подтвердить адрес электронной почты.',
    expiry:
      'Срок действия ссылки истекает через {{hours}} часа. Если вы не создавали этот аккаунт, можете проигнорировать письмо.',
  },
  tr: {
    subject: 'E-posta adresinizi doğrulayın',
    intro: 'Hoş geldiniz! E-posta adresinizi doğrulamak için aşağıdaki bağlantıyı açın.',
    expiry:
      'Bu bağlantının süresi {{hours}} saat sonra dolacak. Bu hesabı siz oluşturmadıysanız bu e-postayı yok sayabilirsiniz.',
  },
  uk: {
    subject: 'Підтвердьте свою адресу електронної пошти',
    intro: 'Вітаємо! Відкрийте посилання нижче, щоб підтвердити свою адресу електронної пошти.',
    expiry:
      'Термін дії посилання спливає через {{hours}} години. Якщо ви не створювали цей обліковий запис, можете проігнорувати лист.',
  },
  'zh-CN': {
    subject: '确认您的电子邮件地址',
    intro: '欢迎！请打开下方链接以确认您的电子邮件地址。',
    expiry: '此链接将在 {{hours}} 小时后失效。如果您没有创建此账户，可以忽略这封邮件。',
  },
} satisfies Record<Exclude<EmailLocale, 'en-US' | 'en-GB'>, ConfirmationCopy>

export function confirmationEmail(
  config: Pick<RegistrationConfig, 'emailConfirmationSubject' | 'emailConfirmationBody'>,
  url: string,
  expiryHours: number,
  locale: EmailLocale = 'en-US',
): { subject: string; body: string } {
  const copy = locale === 'en-US' || locale === 'en-GB' ? undefined : COPY[locale]
  const subject = config.emailConfirmationSubject
  const body = config.emailConfirmationBody
  // Settings may persist the built-in defaults verbatim. Compare each field independently.
  const usesDefaultSubject = !subject.trim() || subject === DEFAULT_EMAIL_CONFIRMATION_SUBJECT
  const usesDefaultBody = !body.trim() || body === DEFAULT_EMAIL_CONFIRMATION_BODY
  const template =
    usesDefaultBody && copy
      ? [
          copy.intro,
          CONFIRMATION_URL_PLACEHOLDER,
          copy.expiry.replace('{{hours}}', () => expiryHours.toLocaleString(locale)),
        ].join('\n\n')
      : body
  return {
    subject: usesDefaultSubject ? (copy?.subject ?? DEFAULT_EMAIL_CONFIRMATION_SUBJECT) : subject,
    body: renderConfirmationEmailBody(template, url),
  }
}
