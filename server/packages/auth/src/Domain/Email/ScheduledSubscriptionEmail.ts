import { safeHtml } from '@standardrednotes/common'
import type { EmailLocale } from '@standardrednotes/domain-core'

type Copy = {
  checkIn: { subject: string; greeting: string; message: string }
  exit: { subject: string; farewell: string; feedback: string; reply: string }
}

const translations = {
  ar: {
    checkIn: {
      subject: 'نسأل عن تجربتك بعد شهر مع Standard Red Notes',
      greeting: 'مرحبًا،',
      message: 'نأمل أن تجد Standard Red Notes مفيدًا لك.',
    },
    exit: {
      subject: 'هل يمكننا معرفة سبب إلغائك الاشتراك؟',
      farewell: 'يؤسفنا أن نراك تغادر. هدفنا هو تطوير أفضل تطبيق لتدوين الملاحظات مع أعلى مستويات الخصوصية والأمان.',
      feedback:
        'إذا ألغيت الاشتراك بسبب ميزة مفقودة أو ميزة لم تعمل كما توقعت، فأخبرنا بذلك. تساعدنا ملاحظاتك على تحسين Standard Red Notes.',
      reply: 'إذا كانت لديك أسئلة أو ملاحظات أخرى، يمكنك الرد مباشرةً على هذه الرسالة.',
    },
  },
  de: {
    checkIn: {
      subject: 'Wie läuft es nach einem Monat mit Standard Red Notes?',
      greeting: 'Hallo,',
      message: 'wir hoffen, dass Ihnen Standard Red Notes gute Dienste leistet.',
    },
    exit: {
      subject: 'Dürfen wir fragen, warum Sie gekündigt haben?',
      farewell:
        'Wir bedauern, dass Sie gehen. Unser Ziel ist es, die beste, privateste und sicherste Notiz-App zu entwickeln.',
      feedback:
        'Falls Ihnen eine Funktion gefehlt hat oder etwas anders als erwartet funktioniert hat, teilen Sie uns das gerne mit. Ihr Feedback hilft uns, Standard Red Notes zu verbessern.',
      reply: 'Bei weiteren Anmerkungen oder Fragen können Sie direkt auf diese E-Mail antworten.',
    },
  },
  'en-GB': {
    checkIn: {
      subject: 'Checking in after one month with Standard Red Notes',
      greeting: 'Hi there,',
      message: "We hope you've been finding great use out of Standard Red Notes.",
    },
    exit: {
      subject: 'Can we ask why you cancelled?',
      farewell:
        "We're truly sad to see you leave. Our mission is simple: build the best, most private, and most secure note-taking app available.",
      feedback:
        "If you cancelled for another reason, such as a missing feature, or a feature that wasn't behaving or working as you expected, please let us know! We build Standard Red Notes for you, and your feedback is most crucial for us as we continue to evolve and iterate.",
      reply: 'If you have any other thoughts or questions, please feel free to reply directly to this email.',
    },
  },
  es: {
    checkIn: {
      subject: '¿Qué tal después de un mes con Standard Red Notes?',
      greeting: 'Hola:',
      message: 'Esperamos que Standard Red Notes te esté resultando útil.',
    },
    exit: {
      subject: '¿Podemos preguntarte por qué cancelaste tu suscripción?',
      farewell:
        'Sentimos que te vayas. Nuestro objetivo es crear la mejor aplicación de notas, con la máxima privacidad y seguridad.',
      feedback:
        'Si cancelaste porque faltaba una función o algo no funcionó como esperabas, cuéntanoslo. Tus comentarios nos ayudan a mejorar Standard Red Notes.',
      reply: 'Si tienes otras sugerencias o preguntas, puedes responder directamente a este correo.',
    },
  },
  fr: {
    checkIn: {
      subject: 'Comment se passe votre premier mois avec Standard Red Notes ?',
      greeting: 'Bonjour,',
      message: 'Nous espérons que Standard Red Notes vous est utile.',
    },
    exit: {
      subject: 'Pouvons-nous vous demander pourquoi vous avez résilié votre abonnement ?',
      farewell:
        'Nous sommes désolés de vous voir partir. Notre objectif est de créer la meilleure application de prise de notes, avec le plus haut niveau de confidentialité et de sécurité.',
      feedback:
        'Si vous avez résilié votre abonnement parce qu’une fonctionnalité manquait ou ne fonctionnait pas comme prévu, dites-le-nous. Vos retours nous aident à améliorer Standard Red Notes.',
      reply: 'Si vous avez d’autres remarques ou questions, vous pouvez répondre directement à ce courriel.',
    },
  },
  it: {
    checkIn: {
      subject: 'Come va dopo un mese con Standard Red Notes?',
      greeting: 'Ciao,',
      message: 'speriamo che Standard Red Notes ti stia tornando utile.',
    },
    exit: {
      subject: 'Possiamo chiederti perché hai annullato l’abbonamento?',
      farewell:
        'Ci dispiace che tu vada via. Il nostro obiettivo è creare la migliore app per prendere appunti, con la massima riservatezza e sicurezza.',
      feedback:
        'Se hai annullato l’abbonamento perché mancava una funzione o qualcosa non funzionava come previsto, faccelo sapere. I tuoi commenti ci aiutano a migliorare Standard Red Notes.',
      reply: 'Se hai altri commenti o domande, puoi rispondere direttamente a questa email.',
    },
  },
  ja: {
    checkIn: {
      subject: 'Standard Red Notes を使い始めて1か月、いかがですか？',
      greeting: 'こんにちは。',
      message: 'Standard Red Notes がお役に立てていれば幸いです。',
    },
    exit: {
      subject: 'サブスクリプションを解約した理由をお聞かせいただけますか？',
      farewell:
        'ご利用を終了されるとのことで、残念に思います。私たちは、プライバシーとセキュリティを重視した最高のノートアプリを目指しています。',
      feedback:
        '必要な機能がなかったり、機能が期待どおりに動かなかったりした場合は、ぜひお知らせください。皆さまのご意見は Standard Red Notes の改善に役立ちます。',
      reply: 'ほかにもご意見やご質問がありましたら、このメールに直接ご返信ください。',
    },
  },
  ko: {
    checkIn: {
      subject: 'Standard Red Notes와 함께한 한 달, 어떠셨나요?',
      greeting: '안녕하세요.',
      message: 'Standard Red Notes를 유용하게 사용하고 계시기를 바랍니다.',
    },
    exit: {
      subject: '구독을 취소하신 이유를 여쭤봐도 될까요?',
      farewell: '떠나신다니 아쉽습니다. 저희의 목표는 개인정보 보호와 보안이 뛰어난 최고의 메모 앱을 만드는 것입니다.',
      feedback:
        '필요한 기능이 없거나 기능이 예상대로 작동하지 않아 취소하셨다면 알려 주세요. 보내 주신 의견은 Standard Red Notes를 개선하는 데 도움이 됩니다.',
      reply: '다른 의견이나 질문이 있으시면 이 이메일에 바로 답장해 주세요.',
    },
  },
  nl: {
    checkIn: {
      subject: 'Hoe bevalt Standard Red Notes na een maand?',
      greeting: 'Hallo,',
      message: 'We hopen dat Standard Red Notes goed van pas komt.',
    },
    exit: {
      subject: 'Mogen we vragen waarom je je abonnement hebt opgezegd?',
      farewell:
        'Jammer dat je weggaat. Ons doel is om de beste notitie-app te maken, met maximale privacy en veiligheid.',
      feedback:
        'Heb je opgezegd omdat een functie ontbrak of niet werkte zoals verwacht? Laat het ons weten. Met jouw feedback kunnen we Standard Red Notes verbeteren.',
      reply: 'Voor andere opmerkingen of vragen kun je rechtstreeks op deze e-mail antwoorden.',
    },
  },
  pl: {
    checkIn: {
      subject: 'Jak mija pierwszy miesiąc ze Standard Red Notes?',
      greeting: 'Cześć!',
      message: 'Mamy nadzieję, że Standard Red Notes Ci się przydaje.',
    },
    exit: {
      subject: 'Czy możemy zapytać o powód anulowania subskrypcji?',
      farewell:
        'Przykro nam, że odchodzisz. Chcemy stworzyć najlepszą aplikację do notatek, która zapewnia najwyższy poziom prywatności i bezpieczeństwa.',
      feedback:
        'Jeśli powodem anulowania był brak funkcji lub jej nieprawidłowe działanie, daj nam znać. Twoja opinia pomoże nam ulepszać Standard Red Notes.',
      reply: 'Jeśli masz inne uwagi lub pytania, możesz odpowiedzieć bezpośrednio na tę wiadomość.',
    },
  },
  'pt-BR': {
    checkIn: {
      subject: 'Como foi seu primeiro mês com o Standard Red Notes?',
      greeting: 'Olá!',
      message: 'Esperamos que o Standard Red Notes esteja sendo útil para você.',
    },
    exit: {
      subject: 'Podemos perguntar por que você cancelou sua assinatura?',
      farewell:
        'É uma pena que você esteja indo embora. Nosso objetivo é criar o melhor aplicativo de anotações, com o máximo de privacidade e segurança.',
      feedback:
        'Se você cancelou porque faltava um recurso ou algo não funcionou como esperado, conte para nós. Sua opinião nos ajuda a melhorar o Standard Red Notes.',
      reply: 'Se tiver outras sugestões ou dúvidas, fique à vontade para responder diretamente a este e-mail.',
    },
  },
  'pt-PT': {
    checkIn: {
      subject: 'Como correu o seu primeiro mês com o Standard Red Notes?',
      greeting: 'Olá,',
      message: 'Esperamos que o Standard Red Notes lhe esteja a ser útil.',
    },
    exit: {
      subject: 'Podemos perguntar por que motivo cancelou a sua subscrição?',
      farewell:
        'Lamentamos que nos deixe. O nosso objetivo é criar a melhor aplicação de notas, com a máxima privacidade e segurança.',
      feedback:
        'Se cancelou porque faltava uma funcionalidade ou porque algo não funcionou como esperava, diga-nos. A sua opinião ajuda-nos a melhorar o Standard Red Notes.',
      reply: 'Se tiver outras sugestões ou perguntas, pode responder diretamente a este email.',
    },
  },
  ru: {
    checkIn: {
      subject: 'Как прошёл ваш первый месяц со Standard Red Notes?',
      greeting: 'Здравствуйте!',
      message: 'Надеемся, что Standard Red Notes оказался для вас полезным.',
    },
    exit: {
      subject: 'Можем ли мы узнать, почему вы отменили подписку?',
      farewell:
        'Нам жаль, что вы уходите. Мы стремимся создать лучшее приложение для заметок с максимальной конфиденциальностью и безопасностью.',
      feedback:
        'Если вы отменили подписку из-за отсутствующей функции или если что-то работало не так, как ожидалось, сообщите нам об этом. Ваши отзывы помогают нам улучшать Standard Red Notes.',
      reply: 'Если у вас есть другие замечания или вопросы, ответьте на это письмо.',
    },
  },
  tr: {
    checkIn: {
      subject: 'Standard Red Notes ile ilk ayınız nasıl geçti?',
      greeting: 'Merhaba,',
      message: 'Standard Red Notes’un işinize yaradığını umuyoruz.',
    },
    exit: {
      subject: 'Aboneliğinizi neden iptal ettiğinizi sorabilir miyiz?',
      farewell:
        'Ayrılmanıza üzüldük. Amacımız, gizlilik ve güvenliği ön planda tutan en iyi not alma uygulamasını geliştirmek.',
      feedback:
        'Eksik bir özellik veya beklediğiniz gibi çalışmayan bir işlev nedeniyle iptal ettiyseniz lütfen bize bildirin. Görüşleriniz Standard Red Notes’u geliştirmemize yardımcı oluyor.',
      reply: 'Başka görüşleriniz veya sorularınız varsa bu e-postayı doğrudan yanıtlayabilirsiniz.',
    },
  },
  uk: {
    checkIn: {
      subject: 'Як минув ваш перший місяць зі Standard Red Notes?',
      greeting: 'Вітаємо!',
      message: 'Сподіваємося, що Standard Red Notes став вам у пригоді.',
    },
    exit: {
      subject: 'Чи можемо ми запитати, чому ви скасували підписку?',
      farewell:
        'Нам шкода, що ви йдете. Ми прагнемо створити найкращий застосунок для нотаток із найвищим рівнем приватності та безпеки.',
      feedback:
        'Якщо ви скасували підписку через відсутню функцію або щось працювало не так, як ви очікували, повідомте нам. Ваші відгуки допомагають удосконалювати Standard Red Notes.',
      reply: 'Якщо маєте інші зауваження чи запитання, можете відповісти безпосередньо на цей лист.',
    },
  },
  'zh-CN': {
    checkIn: {
      subject: '使用 Standard Red Notes 一个月了，体验如何？',
      greeting: '您好！',
      message: '希望 Standard Red Notes 对您有所帮助。',
    },
    exit: {
      subject: '可以告诉我们您取消订阅的原因吗？',
      farewell: '很遗憾看到您离开。我们的目标是打造一款出色的笔记应用，尽可能保障您的隐私和安全。',
      feedback:
        '如果您是因为缺少某项功能，或者某项功能没有达到预期而取消订阅，欢迎告诉我们。您的反馈有助于我们改进 Standard Red Notes。',
      reply: '如果您还有其他想法或问题，可以直接回复这封邮件。',
    },
  },
} satisfies Record<Exclude<EmailLocale, 'en-US'>, Copy>

export function localizeScheduledSubscriptionEmail(
  kind: keyof Copy,
  locale: EmailLocale,
): { subject: string; body: string } | undefined {
  if (locale === 'en-US') {
    return undefined
  }

  const copy = translations[locale]
  const direction = locale === 'ar' ? 'rtl' : 'ltr'
  if (kind === 'checkIn') {
    return {
      subject: copy.checkIn.subject,
      body: safeHtml`<div lang="${locale}" dir="${direction}"><p>${copy.checkIn.greeting}</p><p>${copy.checkIn.message}</p></div>`,
    }
  }

  return {
    subject: copy.exit.subject,
    body: safeHtml`<div lang="${locale}" dir="${direction}"><p>${copy.exit.farewell}</p><p>${copy.exit.feedback}</p><p>${copy.exit.reply}</p></div>`,
  }
}
