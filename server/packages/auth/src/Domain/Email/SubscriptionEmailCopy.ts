import type { EmailLocale } from '@standardrednotes/domain-core'

const english = {
  inviteSubject: 'You have been invited to a Standard Notes subscription',
  inviteIntro:
    '{{inviter}} has invited you to share the benefits of their Standard Notes premium subscription at no cost.',
  acceptInvite: 'Accept invite',
  dashboardSubject: 'Access to your Standard Notes Subscription Dashboard',
  dashboardTitle: 'Access your Standard Notes Subscription Dashboard',
  registeredEmail: 'Registered as {{email}}',
  dashboardLink: 'Link to your subscription dashboard',
}

export const SUBSCRIPTION_EMAIL_COPY = {
  'en-US': english,
  'en-GB': english,
  ar: {
    inviteSubject: 'دعوة للمشاركة في اشتراك Standard Notes',
    inviteIntro: 'دعاك {{inviter}} للاستفادة من مزايا اشتراكه المميز في Standard Notes مجانًا.',
    acceptInvite: 'قبول الدعوة',
    dashboardSubject: 'الوصول إلى لوحة إدارة اشتراك Standard Notes',
    dashboardTitle: 'لوحة إدارة اشتراكك في Standard Notes',
    registeredEmail: 'عنوان البريد المسجّل: {{email}}',
    dashboardLink: 'رابط لوحة إدارة الاشتراك',
  },
  de: {
    inviteSubject: 'Einladung zu einem Standard-Notes-Abonnement',
    inviteIntro:
      '{{inviter}} hat Sie eingeladen, die Vorteile eines Standard-Notes-Premiumabonnements kostenlos mitzunutzen.',
    acceptInvite: 'Einladung annehmen',
    dashboardSubject: 'Zugang zu Ihrer Standard-Notes-Aboübersicht',
    dashboardTitle: 'Ihre Standard-Notes-Aboübersicht',
    registeredEmail: 'Registriert als {{email}}',
    dashboardLink: 'Link zu Ihrer Aboübersicht',
  },
  es: {
    inviteSubject: 'Te han invitado a una suscripción de Standard Notes',
    inviteIntro:
      '{{inviter}} te ha invitado a disfrutar gratis de las ventajas de su suscripción prémium de Standard Notes.',
    acceptInvite: 'Aceptar invitación',
    dashboardSubject: 'Acceso al panel de tu suscripción de Standard Notes',
    dashboardTitle: 'Panel de tu suscripción de Standard Notes',
    registeredEmail: 'Correo registrado: {{email}}',
    dashboardLink: 'Enlace al panel de tu suscripción',
  },
  fr: {
    inviteSubject: 'Vous avez reçu une invitation à un abonnement Standard Notes',
    inviteIntro:
      '{{inviter}} vous invite à profiter gratuitement des avantages de son abonnement Premium à Standard Notes.',
    acceptInvite: 'Accepter l’invitation',
    dashboardSubject: 'Accès au tableau de bord de votre abonnement Standard Notes',
    dashboardTitle: 'Tableau de bord de votre abonnement Standard Notes',
    registeredEmail: 'Adresse enregistrée : {{email}}',
    dashboardLink: 'Lien vers le tableau de bord de votre abonnement',
  },
  it: {
    inviteSubject: 'Invito a un abbonamento Standard Notes',
    inviteIntro:
      '{{inviter}} ti ha invitato a usufruire gratuitamente dei vantaggi del suo abbonamento Premium a Standard Notes.',
    acceptInvite: 'Accetta l’invito',
    dashboardSubject: 'Accesso alla dashboard del tuo abbonamento Standard Notes',
    dashboardTitle: 'Dashboard del tuo abbonamento Standard Notes',
    registeredEmail: 'Registrato come {{email}}',
    dashboardLink: 'Link alla dashboard del tuo abbonamento',
  },
  ja: {
    inviteSubject: 'Standard Notes のサブスクリプションへの招待',
    inviteIntro: '{{inviter}} さんが、Standard Notes のプレミアムプランの特典を無料で利用できるよう招待しました。',
    acceptInvite: '招待を承諾する',
    dashboardSubject: 'Standard Notes のサブスクリプション管理画面へのアクセス',
    dashboardTitle: 'Standard Notes のサブスクリプション管理画面',
    registeredEmail: '登録済みメールアドレス：{{email}}',
    dashboardLink: 'サブスクリプション管理画面へのリンク',
  },
  ko: {
    inviteSubject: 'Standard Notes 구독에 초대되었습니다',
    inviteIntro: '{{inviter}}님이 Standard Notes 프리미엄 구독 혜택을 무료로 이용할 수 있도록 초대했습니다.',
    acceptInvite: '초대 수락',
    dashboardSubject: 'Standard Notes 구독 대시보드 접속',
    dashboardTitle: 'Standard Notes 구독 대시보드',
    registeredEmail: '등록 이메일: {{email}}',
    dashboardLink: '구독 대시보드 링크',
  },
  nl: {
    inviteSubject: 'Je bent uitgenodigd voor een Standard Notes-abonnement',
    inviteIntro:
      '{{inviter}} heeft je uitgenodigd om gratis mee te profiteren van een Standard Notes Premium-abonnement.',
    acceptInvite: 'Uitnodiging accepteren',
    dashboardSubject: 'Toegang tot je Standard Notes-abonnementsdashboard',
    dashboardTitle: 'Je Standard Notes-abonnementsdashboard',
    registeredEmail: 'Geregistreerd als {{email}}',
    dashboardLink: 'Link naar je abonnementsdashboard',
  },
  pl: {
    inviteSubject: 'Zaproszenie do subskrypcji Standard Notes',
    inviteIntro:
      '{{inviter}} zaprasza Cię do bezpłatnego korzystania z zalet swojej subskrypcji Premium w Standard Notes.',
    acceptInvite: 'Zaakceptuj zaproszenie',
    dashboardSubject: 'Dostęp do panelu subskrypcji Standard Notes',
    dashboardTitle: 'Panel Twojej subskrypcji Standard Notes',
    registeredEmail: 'Zarejestrowany adres: {{email}}',
    dashboardLink: 'Link do panelu subskrypcji',
  },
  'pt-BR': {
    inviteSubject: 'Você recebeu um convite para uma assinatura do Standard Notes',
    inviteIntro:
      '{{inviter}} convidou você a aproveitar gratuitamente os benefícios da assinatura premium do Standard Notes.',
    acceptInvite: 'Aceitar convite',
    dashboardSubject: 'Acesso ao painel da sua assinatura do Standard Notes',
    dashboardTitle: 'Painel da sua assinatura do Standard Notes',
    registeredEmail: 'E-mail cadastrado: {{email}}',
    dashboardLink: 'Link para o painel da sua assinatura',
  },
  'pt-PT': {
    inviteSubject: 'Recebeu um convite para uma subscrição do Standard Notes',
    inviteIntro:
      '{{inviter}} convidou-o a usufruir gratuitamente das vantagens da sua subscrição premium do Standard Notes.',
    acceptInvite: 'Aceitar convite',
    dashboardSubject: 'Acesso ao painel da sua subscrição do Standard Notes',
    dashboardTitle: 'Painel da sua subscrição do Standard Notes',
    registeredEmail: 'Endereço registado: {{email}}',
    dashboardLink: 'Ligação para o painel da sua subscrição',
  },
  ru: {
    inviteSubject: 'Вас пригласили пользоваться подпиской Standard Notes',
    inviteIntro:
      '{{inviter}} приглашает вас бесплатно пользоваться преимуществами своей премиум-подписки на Standard Notes.',
    acceptInvite: 'Принять приглашение',
    dashboardSubject: 'Доступ к панели управления подпиской Standard Notes',
    dashboardTitle: 'Панель управления вашей подпиской Standard Notes',
    registeredEmail: 'Адрес регистрации: {{email}}',
    dashboardLink: 'Ссылка на панель управления подпиской',
  },
  tr: {
    inviteSubject: 'Standard Notes aboneliğine davet edildiniz',
    inviteIntro:
      '{{inviter}}, Standard Notes premium aboneliğinin avantajlarından ücretsiz yararlanmanız için sizi davet etti.',
    acceptInvite: 'Daveti kabul et',
    dashboardSubject: 'Standard Notes abonelik panonuza erişim',
    dashboardTitle: 'Standard Notes abonelik panonuz',
    registeredEmail: 'Kayıtlı e-posta adresi: {{email}}',
    dashboardLink: 'Abonelik panonuzun bağlantısı',
  },
  uk: {
    inviteSubject: 'Вас запросили користуватися підпискою Standard Notes',
    inviteIntro: '{{inviter}} запрошує вас безплатно користуватися перевагами своєї преміумпідписки Standard Notes.',
    acceptInvite: 'Прийняти запрошення',
    dashboardSubject: 'Доступ до панелі керування підпискою Standard Notes',
    dashboardTitle: 'Панель керування вашою підпискою Standard Notes',
    registeredEmail: 'Адреса реєстрації: {{email}}',
    dashboardLink: 'Посилання на панель керування підпискою',
  },
  'zh-CN': {
    inviteSubject: '您已获邀加入 Standard Notes 订阅',
    inviteIntro: '{{inviter}} 邀请您免费享用其 Standard Notes 高级订阅权益。',
    acceptInvite: '接受邀请',
    dashboardSubject: '访问您的 Standard Notes 订阅控制台',
    dashboardTitle: '您的 Standard Notes 订阅控制台',
    registeredEmail: '注册邮箱：{{email}}',
    dashboardLink: '订阅控制台链接',
  },
} satisfies Record<EmailLocale, typeof english>
