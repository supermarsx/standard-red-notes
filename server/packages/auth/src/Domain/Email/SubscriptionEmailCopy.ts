import type { EmailLocale } from '@standardrednotes/domain-core'

const english = {
  inviteSubject: 'You have been invited to a Standard Red Notes subscription',
  inviteIntro:
    '{{inviter}} has invited you to share the benefits of their Standard Red Notes premium subscription at no cost.',
  acceptInvite: 'Accept invite',
  dashboardSubject: 'Access to your Standard Red Notes Subscription Dashboard',
  dashboardTitle: 'Access your Standard Red Notes Subscription Dashboard',
  registeredEmail: 'Registered as {{email}}',
  dashboardLink: 'Link to your subscription dashboard',
}

export const SUBSCRIPTION_EMAIL_COPY = {
  'en-US': english,
  'en-GB': english,
  ar: {
    inviteSubject: 'دعوة للمشاركة في اشتراك Standard Red Notes',
    inviteIntro: 'دعاك {{inviter}} للاستفادة من مزايا اشتراكه المميز في Standard Red Notes مجانًا.',
    acceptInvite: 'قبول الدعوة',
    dashboardSubject: 'الوصول إلى لوحة إدارة اشتراك Standard Red Notes',
    dashboardTitle: 'لوحة إدارة اشتراكك في Standard Red Notes',
    registeredEmail: 'عنوان البريد المسجّل: {{email}}',
    dashboardLink: 'رابط لوحة إدارة الاشتراك',
  },
  de: {
    inviteSubject: 'Einladung zu einem Standard-Red-Notes-Abonnement',
    inviteIntro:
      '{{inviter}} hat Sie eingeladen, die Vorteile eines Standard-Red-Notes-Premiumabonnements kostenlos mitzunutzen.',
    acceptInvite: 'Einladung annehmen',
    dashboardSubject: 'Zugang zu Ihrer Standard-Red-Notes-Aboübersicht',
    dashboardTitle: 'Ihre Standard-Red-Notes-Aboübersicht',
    registeredEmail: 'Registriert als {{email}}',
    dashboardLink: 'Link zu Ihrer Aboübersicht',
  },
  es: {
    inviteSubject: 'Te han invitado a una suscripción de Standard Red Notes',
    inviteIntro:
      '{{inviter}} te ha invitado a disfrutar gratis de las ventajas de su suscripción prémium de Standard Red Notes.',
    acceptInvite: 'Aceptar invitación',
    dashboardSubject: 'Acceso al panel de tu suscripción de Standard Red Notes',
    dashboardTitle: 'Panel de tu suscripción de Standard Red Notes',
    registeredEmail: 'Correo registrado: {{email}}',
    dashboardLink: 'Enlace al panel de tu suscripción',
  },
  fr: {
    inviteSubject: 'Vous avez reçu une invitation à un abonnement Standard Red Notes',
    inviteIntro:
      '{{inviter}} vous invite à profiter gratuitement des avantages de son abonnement Premium à Standard Red Notes.',
    acceptInvite: 'Accepter l’invitation',
    dashboardSubject: 'Accès au tableau de bord de votre abonnement Standard Red Notes',
    dashboardTitle: 'Tableau de bord de votre abonnement Standard Red Notes',
    registeredEmail: 'Adresse enregistrée : {{email}}',
    dashboardLink: 'Lien vers le tableau de bord de votre abonnement',
  },
  it: {
    inviteSubject: 'Invito a un abbonamento Standard Red Notes',
    inviteIntro:
      '{{inviter}} ti ha invitato a usufruire gratuitamente dei vantaggi del suo abbonamento Premium a Standard Red Notes.',
    acceptInvite: 'Accetta l’invito',
    dashboardSubject: 'Accesso alla dashboard del tuo abbonamento Standard Red Notes',
    dashboardTitle: 'Dashboard del tuo abbonamento Standard Red Notes',
    registeredEmail: 'Registrato come {{email}}',
    dashboardLink: 'Link alla dashboard del tuo abbonamento',
  },
  ja: {
    inviteSubject: 'Standard Red Notes のサブスクリプションへの招待',
    inviteIntro: '{{inviter}} さんが、Standard Red Notes のプレミアムプランの特典を無料で利用できるよう招待しました。',
    acceptInvite: '招待を承諾する',
    dashboardSubject: 'Standard Red Notes のサブスクリプション管理画面へのアクセス',
    dashboardTitle: 'Standard Red Notes のサブスクリプション管理画面',
    registeredEmail: '登録済みメールアドレス：{{email}}',
    dashboardLink: 'サブスクリプション管理画面へのリンク',
  },
  ko: {
    inviteSubject: 'Standard Red Notes 구독에 초대되었습니다',
    inviteIntro: '{{inviter}}님이 Standard Red Notes 프리미엄 구독 혜택을 무료로 이용할 수 있도록 초대했습니다.',
    acceptInvite: '초대 수락',
    dashboardSubject: 'Standard Red Notes 구독 대시보드 접속',
    dashboardTitle: 'Standard Red Notes 구독 대시보드',
    registeredEmail: '등록 이메일: {{email}}',
    dashboardLink: '구독 대시보드 링크',
  },
  nl: {
    inviteSubject: 'Je bent uitgenodigd voor een Standard Red Notes-abonnement',
    inviteIntro:
      '{{inviter}} heeft je uitgenodigd om gratis mee te profiteren van een Standard Red Notes Premium-abonnement.',
    acceptInvite: 'Uitnodiging accepteren',
    dashboardSubject: 'Toegang tot je Standard Red Notes-abonnementsdashboard',
    dashboardTitle: 'Je Standard Red Notes-abonnementsdashboard',
    registeredEmail: 'Geregistreerd als {{email}}',
    dashboardLink: 'Link naar je abonnementsdashboard',
  },
  pl: {
    inviteSubject: 'Zaproszenie do subskrypcji Standard Red Notes',
    inviteIntro:
      '{{inviter}} zaprasza Cię do bezpłatnego korzystania z zalet swojej subskrypcji Premium w Standard Red Notes.',
    acceptInvite: 'Zaakceptuj zaproszenie',
    dashboardSubject: 'Dostęp do panelu subskrypcji Standard Red Notes',
    dashboardTitle: 'Panel Twojej subskrypcji Standard Red Notes',
    registeredEmail: 'Zarejestrowany adres: {{email}}',
    dashboardLink: 'Link do panelu subskrypcji',
  },
  'pt-BR': {
    inviteSubject: 'Você recebeu um convite para uma assinatura do Standard Red Notes',
    inviteIntro:
      '{{inviter}} convidou você a aproveitar gratuitamente os benefícios da assinatura premium do Standard Red Notes.',
    acceptInvite: 'Aceitar convite',
    dashboardSubject: 'Acesso ao painel da sua assinatura do Standard Red Notes',
    dashboardTitle: 'Painel da sua assinatura do Standard Red Notes',
    registeredEmail: 'E-mail cadastrado: {{email}}',
    dashboardLink: 'Link para o painel da sua assinatura',
  },
  'pt-PT': {
    inviteSubject: 'Recebeu um convite para uma subscrição do Standard Red Notes',
    inviteIntro:
      '{{inviter}} convidou-o a usufruir gratuitamente das vantagens da sua subscrição premium do Standard Red Notes.',
    acceptInvite: 'Aceitar convite',
    dashboardSubject: 'Acesso ao painel da sua subscrição do Standard Red Notes',
    dashboardTitle: 'Painel da sua subscrição do Standard Red Notes',
    registeredEmail: 'Endereço registado: {{email}}',
    dashboardLink: 'Ligação para o painel da sua subscrição',
  },
  ru: {
    inviteSubject: 'Вас пригласили пользоваться подпиской Standard Red Notes',
    inviteIntro:
      '{{inviter}} приглашает вас бесплатно пользоваться преимуществами своей премиум-подписки на Standard Red Notes.',
    acceptInvite: 'Принять приглашение',
    dashboardSubject: 'Доступ к панели управления подпиской Standard Red Notes',
    dashboardTitle: 'Панель управления вашей подпиской Standard Red Notes',
    registeredEmail: 'Адрес регистрации: {{email}}',
    dashboardLink: 'Ссылка на панель управления подпиской',
  },
  tr: {
    inviteSubject: 'Standard Red Notes aboneliğine davet edildiniz',
    inviteIntro:
      '{{inviter}}, Standard Red Notes premium aboneliğinin avantajlarından ücretsiz yararlanmanız için sizi davet etti.',
    acceptInvite: 'Daveti kabul et',
    dashboardSubject: 'Standard Red Notes abonelik panonuza erişim',
    dashboardTitle: 'Standard Red Notes abonelik panonuz',
    registeredEmail: 'Kayıtlı e-posta adresi: {{email}}',
    dashboardLink: 'Abonelik panonuzun bağlantısı',
  },
  uk: {
    inviteSubject: 'Вас запросили користуватися підпискою Standard Red Notes',
    inviteIntro:
      '{{inviter}} запрошує вас безплатно користуватися перевагами своєї преміумпідписки Standard Red Notes.',
    acceptInvite: 'Прийняти запрошення',
    dashboardSubject: 'Доступ до панелі керування підпискою Standard Red Notes',
    dashboardTitle: 'Панель керування вашою підпискою Standard Red Notes',
    registeredEmail: 'Адреса реєстрації: {{email}}',
    dashboardLink: 'Посилання на панель керування підпискою',
  },
  'zh-CN': {
    inviteSubject: '您已获邀加入 Standard Red Notes 订阅',
    inviteIntro: '{{inviter}} 邀请您免费享用其 Standard Red Notes 高级订阅权益。',
    acceptInvite: '接受邀请',
    dashboardSubject: '访问您的 Standard Red Notes 订阅控制台',
    dashboardTitle: '您的 Standard Red Notes 订阅控制台',
    registeredEmail: '注册邮箱：{{email}}',
    dashboardLink: '订阅控制台链接',
  },
} satisfies Record<EmailLocale, typeof english>
