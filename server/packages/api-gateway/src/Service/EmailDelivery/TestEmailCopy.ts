const english = {
  subject: 'Standard Red Notes email delivery test',
  text: 'This message confirms that your Standard Red Notes server can deliver email using its configured relay.',
}

export const TEST_EMAIL_COPY = {
  'en-US': english,
  'en-GB': english,
  ar: {
    subject: 'اختبار تسليم البريد الإلكتروني من Standard Red Notes',
    text: 'تؤكد هذه الرسالة أن خادم Standard Red Notes يمكنه تسليم البريد الإلكتروني باستخدام مرحّل البريد المحدد في الإعدادات.',
  },
  de: {
    subject: 'Test der E-Mail-Zustellung von Standard Red Notes',
    text: 'Diese Nachricht bestätigt, dass Ihr Standard-Red-Notes-Server E-Mails über das konfigurierte Relay zustellen kann.',
  },
  es: {
    subject: 'Prueba de entrega de correo de Standard Red Notes',
    text: 'Este mensaje confirma que tu servidor de Standard Red Notes puede entregar correo electrónico mediante el servicio de retransmisión configurado.',
  },
  fr: {
    subject: 'Test d’envoi de courriel de Standard Red Notes',
    text: 'Ce message confirme que votre serveur Standard Red Notes peut envoyer des courriels via le relais configuré.',
  },
  it: {
    subject: 'Test di consegna delle email di Standard Red Notes',
    text: 'Questo messaggio conferma che il server Standard Red Notes può consegnare le email tramite il relay configurato.',
  },
  ja: {
    subject: 'Standard Red Notes メール配信テスト',
    text: 'このメールは、Standard Red Notes サーバーが設定済みのリレーを使ってメールを配信できることを確認するためのものです。',
  },
  ko: {
    subject: 'Standard Red Notes 이메일 전송 테스트',
    text: '이 메시지는 Standard Red Notes 서버가 설정된 릴레이를 사용해 이메일을 전송할 수 있음을 확인합니다.',
  },
  nl: {
    subject: 'Test van e-mailbezorging voor Standard Red Notes',
    text: 'Dit bericht bevestigt dat je Standard Red Notes-server e-mail kan bezorgen via de ingestelde relay.',
  },
  pl: {
    subject: 'Test dostarczania poczty Standard Red Notes',
    text: 'Ta wiadomość potwierdza, że serwer Standard Red Notes może dostarczać pocztę przez skonfigurowany serwer przekazujący.',
  },
  'pt-BR': {
    subject: 'Teste de entrega de e-mail do Standard Red Notes',
    text: 'Esta mensagem confirma que seu servidor do Standard Red Notes pode entregar e-mails pelo serviço de retransmissão configurado.',
  },
  'pt-PT': {
    subject: 'Teste de entrega de correio eletrónico do Standard Red Notes',
    text: 'Esta mensagem confirma que o seu servidor Standard Red Notes consegue entregar correio eletrónico através do serviço de retransmissão configurado.',
  },
  ru: {
    subject: 'Проверка доставки почты Standard Red Notes',
    text: 'Это письмо подтверждает, что сервер Standard Red Notes может доставлять почту через настроенный почтовый ретранслятор.',
  },
  tr: {
    subject: 'Standard Red Notes e-posta teslimat testi',
    text: 'Bu mesaj, Standard Red Notes sunucunuzun yapılandırılmış aktarma hizmeti üzerinden e-posta teslim edebildiğini doğrular.',
  },
  uk: {
    subject: 'Перевірка доставки пошти Standard Red Notes',
    text: 'Цей лист підтверджує, що сервер Standard Red Notes може доставляти пошту через налаштований поштовий ретранслятор.',
  },
  'zh-CN': {
    subject: 'Standard Red Notes 邮件投递测试',
    text: '此邮件确认您的 Standard Red Notes 服务器可以通过已配置的邮件中继投递邮件。',
  },
} satisfies Record<string, typeof english>

export type TestEmailLocale = keyof typeof TEST_EMAIL_COPY

export function isTestEmailLocale(value: unknown): value is TestEmailLocale {
  return typeof value === 'string' && Object.hasOwn(TEST_EMAIL_COPY, value)
}
