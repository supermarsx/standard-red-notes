type BackupEncouragementCopy = {
  subject: string
  intro: string
  restore: string
  setup: string
  learnMore: string
}

export const englishBackupEncouragement: BackupEncouragementCopy = {
  subject: 'Enable email backups for your account',
  intro: 'You can enable free daily email backups. Each email contains an encrypted backup of your notes and tags.',
  restore: 'Use a backup to restore your account to an earlier state or import older versions of your notes.',
  setup: 'To get started, open Preferences → Backups → Email Backups in the Standard Red Notes web or desktop app.',
  learnMore: 'Learn more about daily email backups',
}

export const backupEncouragementCopy: ReadonlyMap<string, BackupEncouragementCopy> = new Map([
  ['en-US', englishBackupEncouragement],
  ['en-GB', englishBackupEncouragement],
  [
    'ar',
    {
      subject: 'فعّل النسخ الاحتياطي عبر البريد الإلكتروني لحسابك',
      intro:
        'يمكنك تفعيل نسخ احتياطية يومية مجانية عبر البريد الإلكتروني. تحتوي كل رسالة على نسخة مشفّرة من ملاحظاتك ووسومك.',
      restore: 'استخدم نسخة احتياطية لاستعادة حسابك إلى حالة سابقة أو لاستيراد إصدارات أقدم من ملاحظاتك.',
      setup:
        'للبدء، افتح التفضيلات، ثم النسخ الاحتياطية، ثم النسخ الاحتياطي عبر البريد الإلكتروني في تطبيق Standard Red Notes للويب أو لسطح المكتب.',
      learnMore: 'مزيد من المعلومات عن النسخ الاحتياطية اليومية عبر البريد الإلكتروني',
    },
  ],
  [
    'de',
    {
      subject: 'E-Mail-Sicherungen für Ihr Konto aktivieren',
      intro:
        'Sie können kostenlose tägliche E-Mail-Sicherungen aktivieren. Jede E-Mail enthält eine verschlüsselte Sicherung Ihrer Notizen und Tags.',
      restore:
        'Mit einer Sicherung können Sie einen früheren Kontostand wiederherstellen oder ältere Versionen Ihrer Notizen importieren.',
      setup:
        'Öffnen Sie in der Web- oder Desktop-App von Standard Red Notes die Einstellungen und wählen Sie „Sicherungen“ und dann „E-Mail-Sicherungen“ aus.',
      learnMore: 'Mehr über tägliche E-Mail-Sicherungen erfahren',
    },
  ],
  [
    'es',
    {
      subject: 'Activa las copias de seguridad por correo para tu cuenta',
      intro:
        'Puedes activar copias de seguridad diarias gratuitas por correo. Cada mensaje contiene una copia cifrada de tus notas y etiquetas.',
      restore:
        'Usa una copia para restaurar tu cuenta a un estado anterior o importar versiones antiguas de tus notas.',
      setup:
        'Para empezar, abre Preferencias → Copias de seguridad → Copias de seguridad por correo en la aplicación web o de escritorio de Standard Red Notes.',
      learnMore: 'Más información sobre las copias de seguridad diarias por correo',
    },
  ],
  [
    'fr',
    {
      subject: 'Activez les sauvegardes par courriel pour votre compte',
      intro:
        'Vous pouvez activer gratuitement les sauvegardes quotidiennes par courriel. Chaque message contient une sauvegarde chiffrée de vos notes et de vos étiquettes.',
      restore:
        'Utilisez une sauvegarde pour rétablir votre compte à un état antérieur ou importer d’anciennes versions de vos notes.',
      setup:
        'Pour commencer, ouvrez Préférences → Sauvegardes → Sauvegardes par courriel dans l’application web ou de bureau Standard Red Notes.',
      learnMore: 'En savoir plus sur les sauvegardes quotidiennes par courriel',
    },
  ],
  [
    'it',
    {
      subject: 'Attiva i backup via email per il tuo account',
      intro:
        'Puoi attivare gratuitamente i backup giornalieri via email. Ogni messaggio contiene un backup cifrato delle tue note e dei tuoi tag.',
      restore:
        'Usa un backup per ripristinare lo stato precedente del tuo account o importare versioni meno recenti delle note.',
      setup: 'Per iniziare, apri Preferenze → Backup → Backup via email nell’app web o desktop di Standard Red Notes.',
      learnMore: 'Scopri di più sui backup giornalieri via email',
    },
  ],
  [
    'ja',
    {
      subject: 'アカウントのメールバックアップを有効にする',
      intro:
        '毎日のメールバックアップを無料で有効にできます。各メールには、ノートとタグの暗号化されたバックアップが含まれます。',
      restore:
        'バックアップを使って、アカウントを以前の状態に復元したり、過去のバージョンのノートをインポートしたりできます。',
      setup:
        'Standard Red Notes のウェブ版またはデスクトップ版で「設定」→「バックアップ」→「メールバックアップ」を開いてください。',
      learnMore: '毎日のメールバックアップについて詳しく見る',
    },
  ],
  [
    'ko',
    {
      subject: '계정의 이메일 백업을 활성화하세요',
      intro: '매일 이메일로 백업을 무료로 받을 수 있습니다. 각 이메일에는 노트와 태그의 암호화된 백업이 포함됩니다.',
      restore: '백업으로 계정을 이전 상태로 복원하거나 이전 버전의 노트를 가져올 수 있습니다.',
      setup: 'Standard Red Notes 웹 또는 데스크톱 앱에서 환경설정 → 백업 → 이메일 백업을 여세요.',
      learnMore: '매일 이메일 백업에 대해 자세히 알아보기',
    },
  ],
  [
    'nl',
    {
      subject: 'Schakel e-mailback-ups voor je account in',
      intro:
        'Je kunt gratis dagelijkse e-mailback-ups inschakelen. Elke e-mail bevat een versleutelde back-up van je notities en tags.',
      restore:
        'Gebruik een back-up om je account naar een eerdere staat te herstellen of oudere versies van notities te importeren.',
      setup:
        'Open in de web- of desktopapp van Standard Red Notes Voorkeuren → Back-ups → E-mailback-ups om te beginnen.',
      learnMore: 'Meer over dagelijkse e-mailback-ups',
    },
  ],
  [
    'pl',
    {
      subject: 'Włącz kopie zapasowe przez e-mail dla swojego konta',
      intro:
        'Możesz włączyć bezpłatne codzienne kopie zapasowe przez e-mail. Każda wiadomość zawiera zaszyfrowaną kopię notatek i tagów.',
      restore: 'Użyj kopii zapasowej, aby przywrócić wcześniejszy stan konta lub zaimportować starsze wersje notatek.',
      setup:
        'W aplikacji internetowej lub komputerowej Standard Red Notes otwórz Preferencje → Kopie zapasowe → Kopie zapasowe przez e-mail.',
      learnMore: 'Dowiedz się więcej o codziennych kopiach zapasowych przez e-mail',
    },
  ],
  [
    'pt-BR',
    {
      subject: 'Ative os backups por e-mail para sua conta',
      intro:
        'Você pode ativar backups diários gratuitos por e-mail. Cada mensagem contém um backup criptografado das suas notas e etiquetas.',
      restore:
        'Use um backup para restaurar um estado anterior da sua conta ou importar versões antigas das suas notas.',
      setup:
        'Para começar, abra Preferências → Backups → Backups por e-mail no aplicativo web ou para desktop do Standard Red Notes.',
      learnMore: 'Saiba mais sobre os backups diários por e-mail',
    },
  ],
  [
    'pt-PT',
    {
      subject: 'Ative as cópias de segurança por email para a sua conta',
      intro:
        'Pode ativar cópias de segurança diárias gratuitas por email. Cada mensagem contém uma cópia cifrada das suas notas e etiquetas.',
      restore:
        'Use uma cópia de segurança para repor um estado anterior da sua conta ou importar versões antigas das notas.',
      setup:
        'Para começar, abra Preferências → Cópias de segurança → Cópias de segurança por email na aplicação Web ou de computador do Standard Red Notes.',
      learnMore: 'Saiba mais sobre as cópias de segurança diárias por email',
    },
  ],
  [
    'ru',
    {
      subject: 'Включите отправку резервных копий на почту',
      intro:
        'Вы можете бесплатно получать ежедневные резервные копии по электронной почте. В каждом письме будет зашифрованная копия ваших заметок и меток.',
      restore:
        'Используйте резервную копию, чтобы восстановить предыдущее состояние аккаунта или импортировать старые версии заметок.',
      setup:
        'В веб-версии или настольном приложении Standard Red Notes откройте «Настройки» → «Резервные копии» → «Резервные копии по электронной почте».',
      learnMore: 'Подробнее о ежедневных резервных копиях по электронной почте',
    },
  ],
  [
    'tr',
    {
      subject: 'Hesabınız için e-posta yedeklerini etkinleştirin',
      intro:
        'Ücretsiz günlük e-posta yedeklerini etkinleştirebilirsiniz. Her e-postada notlarınızın ve etiketlerinizin şifreli bir yedeği bulunur.',
      restore:
        'Hesabınızı önceki bir duruma döndürmek veya notlarınızın eski sürümlerini içe aktarmak için bir yedek kullanın.',
      setup:
        'Başlamak için Standard Red Notes web veya masaüstü uygulamasında Tercihler → Yedekler → E-posta Yedekleri bölümünü açın.',
      learnMore: 'Günlük e-posta yedekleri hakkında daha fazla bilgi',
    },
  ],
  [
    'uk',
    {
      subject: 'Увімкніть резервне копіювання електронною поштою для свого облікового запису',
      intro:
        'Ви можете безкоштовно отримувати щоденні резервні копії електронною поштою. Кожне повідомлення містить зашифровану копію ваших нотаток і міток.',
      restore:
        'Скористайтеся копією, щоб відновити попередній стан облікового запису або імпортувати старі версії нотаток.',
      setup:
        'У вебверсії або настільному застосунку Standard Red Notes відкрийте «Налаштування» → «Резервні копії» → «Резервні копії електронною поштою».',
      learnMore: 'Докладніше про щоденні резервні копії електронною поштою',
    },
  ],
  [
    'zh-CN',
    {
      subject: '为您的帐户启用电子邮件备份',
      intro: '您可以免费启用每日电子邮件备份。每封邮件都包含一份加密的笔记和标签备份。',
      restore: '您可以使用备份将帐户恢复到先前状态，或导入旧版笔记。',
      setup: '要开始使用，请在 Standard Red Notes 网页版或桌面版中打开“偏好设置”→“备份”→“电子邮件备份”。',
      learnMore: '详细了解每日电子邮件备份',
    },
  ],
])
