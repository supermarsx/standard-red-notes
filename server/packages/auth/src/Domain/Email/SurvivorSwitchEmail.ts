import type { EmailLocale } from '@standardrednotes/domain-core'

const english = {
  subject: 'A Standard Red Notes message is waiting for you',
  intro: 'Someone set up a Standard Red Notes survivor switch and named you as the recipient.',
  messageIntro: 'They left you this message:',
  noteLinkIntro: 'You can open and decrypt the shared note here:',
}

const copy = {
  'en-US': english,
  'en-GB': english,
  ar: {
    subject: 'هناك رسالة من Standard Red Notes بانتظارك',
    intro: 'أعدّ أحد الأشخاص ميزة الإرسال عند الانقطاع في Standard Red Notes واختارك لتلقّي الرسالة.',
    messageIntro: 'لقد ترك لك هذه الرسالة:',
    noteLinkIntro: 'يمكنك فتح الملاحظة المشتركة وفك تشفيرها من هنا:',
  },
  de: {
    subject: 'Eine Nachricht von Standard Red Notes wartet auf Sie',
    intro:
      'Jemand hat in Standard Red Notes eine automatische Freigabe bei ausbleibender Rückmeldung eingerichtet und Sie als Empfänger ausgewählt.',
    messageIntro: 'Diese Nachricht wurde für Sie hinterlassen:',
    noteLinkIntro: 'Hier können Sie die freigegebene Notiz öffnen und entschlüsseln:',
  },
  es: {
    subject: 'Tienes un mensaje de Standard Red Notes',
    intro: 'Alguien configuró un aviso por inactividad en Standard Red Notes y te eligió como destinatario.',
    messageIntro: 'Te dejó este mensaje:',
    noteLinkIntro: 'Puedes abrir y descifrar la nota compartida aquí:',
  },
  fr: {
    subject: 'Un message de Standard Red Notes vous attend',
    intro:
      'Une personne a configuré un envoi en cas d’inactivité dans Standard Red Notes et vous a désigné comme destinataire.',
    messageIntro: 'Cette personne vous a laissé ce message :',
    noteLinkIntro: 'Vous pouvez ouvrir et déchiffrer la note partagée ici :',
  },
  it: {
    subject: 'Hai un messaggio da Standard Red Notes',
    intro:
      'Una persona ha impostato un invio automatico in caso di inattività in Standard Red Notes e ti ha scelto come destinatario.',
    messageIntro: 'Ti ha lasciato questo messaggio:',
    noteLinkIntro: 'Puoi aprire e decifrare la nota condivisa qui:',
  },
  ja: {
    subject: 'Standard Red Notes にあなた宛てのメッセージがあります',
    intro: 'Standard Red Notes で一定期間確認がない場合の自動送信が設定され、あなたが受信者に指定されました。',
    messageIntro: '次のメッセージが残されています。',
    noteLinkIntro: '共有ノートはここから開いて復号できます。',
  },
  ko: {
    subject: 'Standard Red Notes에서 보낸 메시지가 있습니다',
    intro:
      '누군가 Standard Red Notes에서 일정 기간 확인이 없으면 자동으로 보내도록 설정하고 회원님을 수신자로 지정했습니다.',
    messageIntro: '다음 메시지를 남겼습니다.',
    noteLinkIntro: '여기에서 공유 노트를 열고 복호화할 수 있습니다.',
  },
  nl: {
    subject: 'Er staat een bericht van Standard Red Notes voor je klaar',
    intro:
      'Iemand heeft in Standard Red Notes ingesteld dat er bij inactiviteit automatisch een bericht wordt verstuurd en heeft jou als ontvanger gekozen.',
    messageIntro: 'Diegene heeft dit bericht voor je achtergelaten:',
    noteLinkIntro: 'Hier kun je de gedeelde notitie openen en ontsleutelen:',
  },
  pl: {
    subject: 'Czeka na Ciebie wiadomość ze Standard Red Notes',
    intro:
      'Ktoś skonfigurował w Standard Red Notes automatyczną wysyłkę w razie braku aktywności i wskazał Cię jako odbiorcę.',
    messageIntro: 'Ta osoba zostawiła Ci tę wiadomość:',
    noteLinkIntro: 'Tutaj możesz otworzyć i odszyfrować udostępnioną notatkę:',
  },
  'pt-BR': {
    subject: 'Uma mensagem do Standard Red Notes está esperando por você',
    intro:
      'Alguém configurou um envio automático em caso de inatividade no Standard Red Notes e escolheu você como destinatário.',
    messageIntro: 'Essa pessoa deixou esta mensagem para você:',
    noteLinkIntro: 'Você pode abrir e descriptografar a nota compartilhada aqui:',
  },
  'pt-PT': {
    subject: 'Tem uma mensagem do Standard Red Notes à sua espera',
    intro:
      'Alguém configurou um envio automático em caso de inatividade no Standard Red Notes e escolheu-o como destinatário.',
    messageIntro: 'Essa pessoa deixou-lhe esta mensagem:',
    noteLinkIntro: 'Pode abrir e decifrar a nota partilhada aqui:',
  },
  ru: {
    subject: 'Вас ждёт сообщение от Standard Red Notes',
    intro:
      'Кто-то настроил в Standard Red Notes автоматическую отправку при отсутствии подтверждения и указал вас в качестве получателя.',
    messageIntro: 'Этот человек оставил вам сообщение:',
    noteLinkIntro: 'Открыть и расшифровать заметку можно здесь:',
  },
  tr: {
    subject: "Standard Red Notes'tan bir mesajınız var",
    intro:
      'Bir kişi Standard Red Notes’ta hareketsizlik durumunda otomatik gönderim ayarladı ve sizi alıcı olarak belirledi.',
    messageIntro: 'Size şu mesajı bıraktı:',
    noteLinkIntro: 'Paylaşılan notu buradan açabilir ve şifresini çözebilirsiniz:',
  },
  uk: {
    subject: 'На вас чекає повідомлення від Standard Red Notes',
    intro:
      'Хтось налаштував у Standard Red Notes автоматичне надсилання в разі відсутності підтвердження й указав вас як одержувача.',
    messageIntro: 'Ця людина залишила вам повідомлення:',
    noteLinkIntro: 'Відкрити й розшифрувати спільну нотатку можна тут:',
  },
  'zh-CN': {
    subject: '您有一条来自 Standard Red Notes 的消息',
    intro: '有人在 Standard Red Notes 中设置了未按时签到时自动发送消息，并指定您为接收人。',
    messageIntro: '对方给您留下了这条消息：',
    noteLinkIntro: '您可以在此打开并解密共享笔记：',
  },
} satisfies Record<EmailLocale, typeof english>

export function renderSurvivorSwitchEmail(
  { message, shareUrl }: { message: string | null; shareUrl: string },
  locale: EmailLocale = 'en-US',
): { subject: string; body: string } {
  const { subject, intro, messageIntro, noteLinkIntro } = copy[locale]
  const messageBlock = message === null ? [] : [messageIntro, message]

  return { subject, body: [intro, ...messageBlock, [noteLinkIntro, shareUrl].join('\n')].join('\n\n') }
}
