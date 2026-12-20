import type { EmailLocale } from '@standardrednotes/domain-core'

const english = {
  codeSubject: 'Your sign-in verification code',
  code: 'Your one-time verification code is: {{code}}',
  expiry: 'This code expires in {{minutes}} minutes.',
  approvalSubject: 'Your account has been approved',
  approval: 'Good news — an administrator has approved your account. You can now sign in and start using it.',
  signIn: 'Sign in here: {{url}}',
}

const COPY = {
  'en-US': english,
  'en-GB': english,
  ar: {
    codeSubject: 'رمز التحقق لتسجيل الدخول',
    code: 'رمز التحقق لمرة واحدة هو: {{code}}',
    expiry: 'تنتهي صلاحية هذا الرمز بعد {{minutes}} دقيقة.',
    approvalSubject: 'تمت الموافقة على حسابك',
    approval: 'وافق أحد المسؤولين على حسابك. يمكنك الآن تسجيل الدخول والبدء باستخدامه.',
    signIn: 'سجّل الدخول هنا: {{url}}',
  },
  de: {
    codeSubject: 'Ihr Bestätigungscode für die Anmeldung',
    code: 'Ihr einmaliger Bestätigungscode lautet: {{code}}',
    expiry: 'Dieser Code läuft in {{minutes}} Minuten ab.',
    approvalSubject: 'Ihr Konto wurde freigegeben',
    approval:
      'Ihr Konto wurde von der Administration freigegeben. Sie können sich jetzt anmelden und Ihr Konto nutzen.',
    signIn: 'Hier anmelden: {{url}}',
  },
  es: {
    codeSubject: 'Tu código de verificación para iniciar sesión',
    code: 'Tu código de verificación de un solo uso es: {{code}}',
    expiry: 'Este código caduca en {{minutes}} minutos.',
    approvalSubject: 'Tu cuenta ha sido aprobada',
    approval: 'Un administrador ha aprobado tu cuenta. Ya puedes iniciar sesión y empezar a usarla.',
    signIn: 'Inicia sesión aquí: {{url}}',
  },
  fr: {
    codeSubject: 'Votre code de vérification de connexion',
    code: 'Votre code de vérification à usage unique est le suivant : {{code}}',
    expiry: 'Ce code expire dans {{minutes}} minutes.',
    approvalSubject: 'Votre compte a été approuvé',
    approval:
      'Un administrateur a approuvé votre compte. Vous pouvez maintenant vous connecter et commencer à l’utiliser.',
    signIn: 'Connectez-vous ici : {{url}}',
  },
  it: {
    codeSubject: 'Il tuo codice di verifica per l’accesso',
    code: 'Il tuo codice di verifica monouso è: {{code}}',
    expiry: 'Questo codice scade tra {{minutes}} minuti.',
    approvalSubject: 'Il tuo account è stato approvato',
    approval: 'Un amministratore ha approvato il tuo account. Ora puoi accedere e iniziare a usarlo.',
    signIn: 'Accedi qui: {{url}}',
  },
  ja: {
    codeSubject: 'サインイン用の確認コード',
    code: 'ワンタイム確認コード：{{code}}',
    expiry: 'このコードは{{minutes}}分後に期限切れになります。',
    approvalSubject: 'アカウントが承認されました',
    approval: '管理者がアカウントを承認しました。サインインして利用を開始できます。',
    signIn: 'サインインはこちら：{{url}}',
  },
  ko: {
    codeSubject: '로그인 인증 코드',
    code: '일회용 인증 코드: {{code}}',
    expiry: '이 코드는 {{minutes}}분 후 만료됩니다.',
    approvalSubject: '계정이 승인되었습니다',
    approval: '관리자가 계정을 승인했습니다. 이제 로그인하여 계정을 사용할 수 있습니다.',
    signIn: '여기에서 로그인: {{url}}',
  },
  nl: {
    codeSubject: 'Je verificatiecode voor aanmelden',
    code: 'Je eenmalige verificatiecode is: {{code}}',
    expiry: 'Deze code verloopt over {{minutes}} minuten.',
    approvalSubject: 'Je account is goedgekeurd',
    approval: 'Een beheerder heeft je account goedgekeurd. Je kunt je nu aanmelden en je account gebruiken.',
    signIn: 'Meld je hier aan: {{url}}',
  },
  pl: {
    codeSubject: 'Twój kod weryfikacyjny logowania',
    code: 'Twój jednorazowy kod weryfikacyjny to: {{code}}',
    expiry: 'Ten kod wygaśnie za {{minutes}} minut.',
    approvalSubject: 'Twoje konto zostało zatwierdzone',
    approval: 'Administrator zatwierdził Twoje konto. Możesz się teraz zalogować i zacząć z niego korzystać.',
    signIn: 'Zaloguj się tutaj: {{url}}',
  },
  'pt-BR': {
    codeSubject: 'Seu código de verificação de login',
    code: 'Seu código de verificação de uso único é: {{code}}',
    expiry: 'Este código expira em {{minutes}} minutos.',
    approvalSubject: 'Sua conta foi aprovada',
    approval: 'Um administrador aprovou sua conta. Agora você pode entrar e começar a usá-la.',
    signIn: 'Entre aqui: {{url}}',
  },
  'pt-PT': {
    codeSubject: 'O seu código de verificação de início de sessão',
    code: 'O seu código de verificação de utilização única é: {{code}}',
    expiry: 'Este código expira em {{minutes}} minutos.',
    approvalSubject: 'A sua conta foi aprovada',
    approval: 'Um administrador aprovou a sua conta. Já pode iniciar sessão e começar a utilizá-la.',
    signIn: 'Inicie sessão aqui: {{url}}',
  },
  ru: {
    codeSubject: 'Ваш код подтверждения для входа',
    code: 'Ваш одноразовый код подтверждения: {{code}}',
    expiry: 'Срок действия кода истекает через {{minutes}} минут.',
    approvalSubject: 'Ваш аккаунт одобрен',
    approval: 'Администратор одобрил ваш аккаунт. Теперь вы можете войти и начать им пользоваться.',
    signIn: 'Войти можно здесь: {{url}}',
  },
  tr: {
    codeSubject: 'Oturum açma doğrulama kodunuz',
    code: 'Tek kullanımlık doğrulama kodunuz: {{code}}',
    expiry: 'Bu kodun süresi {{minutes}} dakika sonra dolacak.',
    approvalSubject: 'Hesabınız onaylandı',
    approval: 'Bir yönetici hesabınızı onayladı. Artık oturum açıp hesabınızı kullanmaya başlayabilirsiniz.',
    signIn: 'Buradan oturum açın: {{url}}',
  },
  uk: {
    codeSubject: 'Ваш код підтвердження для входу',
    code: 'Ваш одноразовий код підтвердження: {{code}}',
    expiry: 'Термін дії коду спливає через {{minutes}} хвилин.',
    approvalSubject: 'Ваш обліковий запис схвалено',
    approval: 'Адміністратор схвалив ваш обліковий запис. Тепер ви можете увійти й почати ним користуватися.',
    signIn: 'Увійдіть тут: {{url}}',
  },
  'zh-CN': {
    codeSubject: '您的登录验证码',
    code: '您的一次性验证码为：{{code}}',
    expiry: '此验证码将在 {{minutes}} 分钟后失效。',
    approvalSubject: '您的账户已获批准',
    approval: '管理员已批准您的账户。现在可以登录并开始使用。',
    signIn: '在此登录：{{url}}',
  },
} satisfies Record<EmailLocale, typeof english>

export function verificationCodeEmail(code: string, minutes: number, locale: EmailLocale = 'en-US') {
  const copy = COPY[locale]
  return {
    subject: copy.codeSubject,
    body: [
      copy.code.replace('{{code}}', () => code),
      copy.expiry.replace('{{minutes}}', () => minutes.toLocaleString(locale)),
    ].join('\n\n'),
  }
}

export function approvalEmail(signInUrl: string, locale: EmailLocale = 'en-US') {
  const copy = COPY[locale]
  return {
    subject: copy.approvalSubject,
    body: signInUrl ? [copy.approval, copy.signIn.replace('{{url}}', () => signInUrl)].join('\n\n') : copy.approval,
  }
}
