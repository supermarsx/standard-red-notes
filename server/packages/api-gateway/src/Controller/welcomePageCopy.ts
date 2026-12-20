import type { EmailLocale } from '@standardrednotes/domain-core'

const english = {
  gateway: 'Welcome to the Standard Notes server infrastructure. Learn more at https://docs.standardnotes.com',
  homeServer:
    'Your home server is up and running! Enter the URL of this page into Standard Notes when registering or signing in to begin using your home server.',
}

export const welcomePageCopy = {
  'en-US': english,
  'en-GB': english,
  ar: {
    gateway: 'مرحبًا بك في البنية التحتية لخوادم Standard Notes. تعرّف على المزيد على https://docs.standardnotes.com',
    homeServer:
      'خادمك المنزلي يعمل الآن! لاستخدامه، أدخل عنوان URL لهذه الصفحة في Standard Notes عند إنشاء حساب أو تسجيل الدخول.',
  },
  de: {
    gateway:
      'Willkommen bei der Server-Infrastruktur von Standard Notes. Weitere Informationen findest du unter https://docs.standardnotes.com',
    homeServer:
      'Dein Heimserver läuft! Gib bei der Registrierung oder Anmeldung in Standard Notes die URL dieser Seite ein, um deinen Heimserver zu verwenden.',
  },
  es: {
    gateway:
      'Te damos la bienvenida a la infraestructura de servidores de Standard Notes. Más información en https://docs.standardnotes.com',
    homeServer:
      '¡Tu servidor doméstico está en funcionamiento! Para usarlo, introduce la URL de esta página en Standard Notes al registrarte o iniciar sesión.',
  },
  fr: {
    gateway:
      'Bienvenue sur l’infrastructure serveur de Standard Notes. Pour en savoir plus, consultez https://docs.standardnotes.com',
    homeServer:
      'Votre serveur domestique est opérationnel ! Pour l’utiliser, saisissez l’URL de cette page dans Standard Notes lors de votre inscription ou de votre connexion.',
  },
  it: {
    gateway:
      'Ti diamo il benvenuto nell’infrastruttura server di Standard Notes. Scopri di più su https://docs.standardnotes.com',
    homeServer:
      'Il tuo server domestico è in funzione! Per usarlo, inserisci l’URL di questa pagina in Standard Notes quando ti registri o accedi.',
  },
  ja: {
    gateway: 'Standard Notes のサーバー基盤へようこそ。詳しくは https://docs.standardnotes.com をご覧ください。',
    homeServer:
      'ホームサーバーは稼働しています。利用するには、Standard Notes でアカウントを作成するかログインする際に、このページの URL を入力してください。',
  },
  ko: {
    gateway:
      'Standard Notes 서버 인프라에 오신 것을 환영합니다. 자세한 내용은 https://docs.standardnotes.com 에서 확인하세요.',
    homeServer:
      '홈 서버가 실행 중입니다! 사용하려면 Standard Notes에 가입하거나 로그인할 때 이 페이지의 URL을 입력하세요.',
  },
  nl: {
    gateway:
      'Welkom bij de serverinfrastructuur van Standard Notes. Meer informatie vind je op https://docs.standardnotes.com',
    homeServer:
      'Je thuisserver is actief! Voer bij registratie of aanmelding in Standard Notes de URL van deze pagina in om je thuisserver te gebruiken.',
  },
  pl: {
    gateway:
      'Witaj w infrastrukturze serwerowej Standard Notes. Więcej informacji znajdziesz na https://docs.standardnotes.com',
    homeServer:
      'Twój serwer domowy działa! Aby z niego korzystać, wpisz adres URL tej strony w Standard Notes podczas rejestracji lub logowania.',
  },
  'pt-BR': {
    gateway:
      'Boas-vindas à infraestrutura de servidores do Standard Notes. Saiba mais em https://docs.standardnotes.com',
    homeServer:
      'Seu servidor doméstico está funcionando! Para usá-lo, insira a URL desta página no Standard Notes ao criar uma conta ou entrar.',
  },
  'pt-PT': {
    gateway: 'Bem-vindo à infraestrutura de servidores do Standard Notes. Saiba mais em https://docs.standardnotes.com',
    homeServer:
      'O seu servidor doméstico está a funcionar! Para o utilizar, introduza o URL desta página no Standard Notes ao criar uma conta ou iniciar sessão.',
  },
  ru: {
    gateway: 'Добро пожаловать в серверную инфраструктуру Standard Notes. Подробнее на https://docs.standardnotes.com',
    homeServer:
      'Ваш домашний сервер работает! Чтобы им пользоваться, введите URL этой страницы в Standard Notes при регистрации или входе.',
  },
  tr: {
    gateway:
      'Standard Notes sunucu altyapısına hoş geldiniz. Daha fazla bilgi için https://docs.standardnotes.com adresini ziyaret edin.',
    homeServer:
      'Ev sunucunuz çalışıyor! Kullanmaya başlamak için Standard Notes’ta kaydolurken veya oturum açarken bu sayfanın URL’sini girin.',
  },
  uk: {
    gateway: 'Вітаємо в серверній інфраструктурі Standard Notes. Докладніше на https://docs.standardnotes.com',
    homeServer:
      'Ваш домашній сервер працює! Щоб скористатися ним, введіть URL цієї сторінки в Standard Notes під час реєстрації або входу.',
  },
  'zh-CN': {
    gateway: '欢迎使用 Standard Notes 服务器基础设施。详情请查看 https://docs.standardnotes.com',
    homeServer: '你的家庭服务器已启动并正在运行！要使用它，请在注册或登录 Standard Notes 时输入此页面的网址。',
  },
} satisfies Record<EmailLocale, typeof english>
