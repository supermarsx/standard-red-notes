import type { EmailLocale } from '@standardrednotes/domain-core'

type BackupEmailCopy = Record<
  'subject' | 'part' | 'intro' | 'fileAdvice' | 'linkAdvice' | 'disable' | 'failure' | 'recovery',
  string
>

const COPY = {
  ar: {
    subject: 'نسخة احتياطية من البيانات بتاريخ {{date}}',
    part: '{{subject}} - الجزء {{part}} من {{total}}',
    intro:
      'تجد في المرفقات النسخة الاحتياطية المشفرة لبيانات {{email}}. يمكنك استيراد الملف في تطبيق Standard Red Notes على الويب أو سطح المكتب، أو استخدام برنامج فك التشفير دون اتصال المتاح على standardnotes.com/offline.',
    fileAdvice:
      'لا نرسل مع النسخ الاحتياطية اليومية إلا ملفات txt. لتجنّب التصيد، لا تفتح أي نوع آخر من الملفات وافتح ملف txt في محرر نصوص للتحقق من محتواه قبل فك تشفيره.',
    linkAdvice:
      'لا نضع روابط قابلة للنقر في هذا البريد. تحقق بنفسك من عنوان أداة فك التشفير أعلاه ثم انسخه والصقه في المتصفح.',
    disable:
      'لإيقاف النسخ الاحتياطية اليومية فورًا، أزل إضافة Daily Email Backups من قائمة الإضافات في Standard Red Notes. يمكنك أيضًا الرد على هذا البريد بكلمة «Stop». قد يستغرق الإيقاف اليدوي 72 ساعة أو أكثر.',
    failure: 'تعذّر إنشاء النسخة الاحتياطية عبر البريد الإلكتروني',
    recovery:
      'تعذّر إرفاق النسخة الاحتياطية المشفرة لأن عنصرًا واحدًا على الأقل يتجاوز حد حجم مرفقات البريد. لم تُرسل نسخة جزئية. صدّر بياناتك من التطبيق أو قلّل حجم العنصر أو اطلب من مسؤول الخادم رفع حد المرفقات قبل المحاولة المجدولة التالية.',
  },
  de: {
    subject: 'Datensicherung vom {{date}}',
    part: '{{subject}} – Teil {{part}} von {{total}}',
    intro:
      'Die verschlüsselte Datensicherung für {{email}} befindet sich im Anhang. Importieren Sie die Datei in der Web- oder Desktop-App von Standard Red Notes oder verwenden Sie das Offline-Entschlüsselungsskript unter standardnotes.com/offline.',
    fileAdvice:
      'Tägliche Sicherungen enthalten ausschließlich TXT-Dateien. Öffnen Sie zum Schutz vor Phishing keine anderen Dateitypen. Prüfen Sie den Inhalt der TXT-Datei vor der Entschlüsselung in einem Texteditor.',
    linkAdvice:
      'Diese E-Mail enthält keine anklickbaren Links. Prüfen Sie die obige Adresse des Offline-Skripts und kopieren Sie sie in Ihren Browser.',
    disable:
      'Deinstallieren Sie „Daily Email Backups“ im Erweiterungsmenü von Standard Red Notes, um tägliche Sicherungen sofort zu deaktivieren. Alternativ können Sie mit „Stop“ auf diese E-Mail antworten. Die manuelle Deaktivierung kann 72 Stunden oder länger dauern.',
    failure: 'Ihre E-Mail-Sicherung konnte nicht erstellt werden',
    recovery:
      'Die verschlüsselte Sicherung konnte nicht angehängt werden, weil mindestens ein Element die konfigurierte Größenbeschränkung für E-Mail-Anhänge überschreitet. Es wurde keine Teilsicherung gesendet. Exportieren Sie die Daten in der App, verkleinern Sie das betroffene Element oder bitten Sie die Serveradministration, das Limit vor dem nächsten geplanten Versuch anzuheben.',
  },
  es: {
    subject: 'Copia de seguridad de datos del {{date}}',
    part: '{{subject}} - Parte {{part}} de {{total}}',
    intro:
      'Se adjunta la copia de seguridad cifrada de los datos de {{email}}. Puedes importar el archivo en la aplicación web o de escritorio de Standard Red Notes, o usar el script de descifrado sin conexión disponible en standardnotes.com/offline.',
    fileAdvice:
      'En las copias diarias solo enviamos archivos TXT. Para protegerte del phishing, no abras otros tipos de archivo y revisa el contenido del TXT con un editor de texto antes de descifrarlo.',
    linkAdvice:
      'Este correo no contiene enlaces que se puedan pulsar. Comprueba la dirección del script indicada arriba y cópiala manualmente en el navegador.',
    disable:
      'Para desactivar de inmediato las copias diarias, desinstala «Daily Email Backups» en el menú de extensiones de Standard Red Notes. También puedes responder a este correo con «Stop». La baja manual puede tardar 72 horas o más.',
    failure: 'No se pudo crear tu copia de seguridad por correo',
    recovery:
      'No se pudo adjuntar la copia cifrada porque al menos un elemento supera el límite configurado para los archivos adjuntos. No se envió ninguna copia parcial. Exporta tus datos desde la aplicación, reduce el tamaño del elemento o pide al administrador del servidor que aumente el límite antes del próximo intento programado.',
  },
  fr: {
    subject: 'Sauvegarde des données du {{date}}',
    part: '{{subject}} – Partie {{part}} sur {{total}}',
    intro:
      'La sauvegarde chiffrée des données de {{email}} est jointe à ce message. Vous pouvez importer le fichier dans l’application web ou de bureau Standard Red Notes, ou utiliser le script de déchiffrement hors ligne disponible à l’adresse standardnotes.com/offline.',
    fileAdvice:
      'Les sauvegardes quotidiennes contiennent uniquement des fichiers TXT. Pour vous protéger de l’hameçonnage, n’ouvrez aucun autre type de fichier et vérifiez le contenu du fichier TXT dans un éditeur de texte avant de le déchiffrer.',
    linkAdvice:
      'Ce courriel ne contient aucun lien cliquable. Vérifiez l’adresse du script ci-dessus, puis copiez-la manuellement dans votre navigateur.',
    disable:
      'Pour désactiver immédiatement les sauvegardes quotidiennes, désinstallez « Daily Email Backups » dans le menu des extensions de Standard Red Notes. Vous pouvez aussi répondre « Stop » à ce courriel. La désactivation manuelle peut prendre 72 heures ou plus.',
    failure: 'Impossible de créer votre sauvegarde par courriel',
    recovery:
      'La sauvegarde chiffrée n’a pas pu être jointe, car au moins un élément dépasse la limite de taille configurée pour les pièces jointes. Aucune sauvegarde partielle n’a été envoyée. Exportez vos données depuis l’application, réduisez la taille de l’élément ou demandez à votre administrateur d’augmenter la limite avant le prochain essai prévu.',
  },
  it: {
    subject: 'Backup dei dati del {{date}}',
    part: '{{subject}} - Parte {{part}} di {{total}}',
    intro:
      'Il backup cifrato dei dati di {{email}} è allegato. Puoi importare il file nella versione web o desktop di Standard Red Notes oppure usare lo script di decifratura offline disponibile su standardnotes.com/offline.',
    fileAdvice:
      'I backup giornalieri contengono solo file TXT. Per proteggerti dal phishing, non aprire file di altro tipo e verifica il contenuto del file TXT con un editor di testo prima di decifrarlo.',
    linkAdvice:
      'Questa email non contiene link cliccabili. Verifica l’indirizzo dello script indicato sopra e copialo manualmente nel browser.',
    disable:
      'Per disattivare subito i backup giornalieri, disinstalla «Daily Email Backups» dal menu delle estensioni di Standard Red Notes. In alternativa rispondi a questa email con «Stop». La disattivazione manuale può richiedere 72 ore o più.',
    failure: 'Impossibile creare il backup via email',
    recovery:
      'Non è stato possibile allegare il backup cifrato perché almeno un elemento supera il limite configurato per gli allegati email. Non è stato inviato alcun backup parziale. Esporta i dati dall’app, riduci le dimensioni dell’elemento o chiedi all’amministratore del server di aumentare il limite prima del prossimo tentativo programmato.',
  },
  ja: {
    subject: '{{date}}のデータバックアップ',
    part: '{{subject}}（全{{total}}通のうち{{part}}通目）',
    intro:
      '{{email}} の暗号化データバックアップを添付しました。Standard Red Notes のウェブ版またはデスクトップ版でファイルをインポートするか、standardnotes.com/offline のオフライン復号スクリプトを使用できます。',
    fileAdvice:
      '毎日のバックアップで送信するのは TXT ファイルのみです。フィッシング対策として、ほかの形式のファイルは開かず、復号前に TXT ファイルをテキストエディターで開いて内容を確認してください。',
    linkAdvice:
      'このメールにクリックできるリンクは含まれません。上記のスクリプトのアドレスを確認し、ブラウザーに手動でコピーして貼り付けてください。',
    disable:
      '毎日のバックアップをすぐに無効にするには、Standard Red Notes の拡張機能メニューで「Daily Email Backups」をアンインストールしてください。このメールに「Stop」と返信して停止することもできます。手動での停止には72時間以上かかる場合があります。',
    failure: 'メールバックアップを作成できませんでした',
    recovery:
      '少なくとも1つの項目がメール添付ファイルのサイズ上限を超えているため、暗号化バックアップを添付できませんでした。部分的なバックアップは送信されていません。アプリからデータをエクスポートするか、項目のサイズを減らすか、次の定期実行までにサーバー管理者に上限の引き上げを依頼してください。',
  },
  ko: {
    subject: '{{date}} 데이터 백업',
    part: '{{subject}} (총 {{total}}개 중 {{part}}번째)',
    intro:
      '{{email}}의 암호화된 데이터 백업을 첨부했습니다. Standard Red Notes 웹 또는 데스크톱 앱에서 파일을 가져오거나 standardnotes.com/offline에서 제공하는 오프라인 복호화 스크립트를 사용할 수 있습니다.',
    fileAdvice:
      '일일 백업은 TXT 파일로만 전송됩니다. 피싱을 방지하려면 다른 형식의 파일을 열지 말고, 복호화하기 전에 텍스트 편집기에서 TXT 파일의 내용을 확인하세요.',
    linkAdvice:
      '이 이메일에는 클릭할 수 있는 링크가 없습니다. 위의 스크립트 주소를 직접 확인한 뒤 브라우저에 복사해 붙여넣으세요.',
    disable:
      '일일 백업을 즉시 끄려면 Standard Red Notes의 확장 기능 메뉴에서 ‘Daily Email Backups’를 제거하세요. 또는 이 이메일에 ‘Stop’이라고 회신하세요. 수동으로 해지하는 데 72시간 이상 걸릴 수 있습니다.',
    failure: '이메일 백업을 만들 수 없습니다',
    recovery:
      '하나 이상의 항목이 설정된 이메일 첨부 용량 제한을 초과하여 암호화된 백업을 첨부하지 못했습니다. 부분 백업은 전송되지 않았습니다. 앱에서 데이터를 내보내거나, 항목의 크기를 줄이거나, 다음 예약 시도 전에 서버 관리자에게 첨부 용량 한도를 높여 달라고 요청하세요.',
  },
  nl: {
    subject: 'Gegevensback-up van {{date}}',
    part: '{{subject}} - Deel {{part}} van {{total}}',
    intro:
      'De versleutelde gegevensback-up voor {{email}} staat in de bijlage. Importeer het bestand in de web- of desktop-app van Standard Red Notes of gebruik het offline ontsleutelingsscript op standardnotes.com/offline.',
    fileAdvice:
      'Bij dagelijkse back-ups sturen we uitsluitend TXT-bestanden. Open ter bescherming tegen phishing geen andere bestandstypen en controleer het TXT-bestand in een teksteditor voordat je het ontsleutelt.',
    linkAdvice:
      'Deze e-mail bevat geen aanklikbare links. Controleer het adres van het script hierboven en kopieer het handmatig naar je browser.',
    disable:
      'Verwijder ‘Daily Email Backups’ in het extensiemenu van Standard Red Notes om dagelijkse back-ups direct uit te schakelen. Je kunt ook op deze e-mail antwoorden met ‘Stop’. Handmatig afmelden kan 72 uur of langer duren.',
    failure: 'Je e-mailback-up kon niet worden gemaakt',
    recovery:
      'De versleutelde back-up kon niet worden bijgevoegd omdat minstens één item groter is dan de ingestelde limiet voor e-mailbijlagen. Er is geen gedeeltelijke back-up verzonden. Exporteer je gegevens vanuit de app, verklein het item of vraag je serverbeheerder de limiet vóór de volgende geplande poging te verhogen.',
  },
  pl: {
    subject: 'Kopia zapasowa danych z {{date}}',
    part: '{{subject}} — część {{part}} z {{total}}',
    intro:
      'W załączniku znajduje się zaszyfrowana kopia zapasowa danych dla {{email}}. Plik można zaimportować w aplikacji internetowej lub komputerowej Standard Red Notes albo odszyfrować za pomocą skryptu offline dostępnego pod adresem standardnotes.com/offline.',
    fileAdvice:
      'W ramach codziennych kopii zapasowych wysyłamy wyłącznie pliki TXT. Aby chronić się przed phishingiem, nie otwieraj plików innego typu, a przed odszyfrowaniem sprawdź zawartość pliku TXT w edytorze tekstu.',
    linkAdvice:
      'Ta wiadomość nie zawiera klikalnych odnośników. Sprawdź podany wyżej adres skryptu i skopiuj go ręcznie do przeglądarki.',
    disable:
      'Aby natychmiast wyłączyć codzienne kopie zapasowe, odinstaluj „Daily Email Backups” w menu rozszerzeń Standard Red Notes. Możesz również odpowiedzieć na tę wiadomość słowem „Stop”. Ręczne wyłączenie może potrwać co najmniej 72 godziny.',
    failure: 'Nie udało się utworzyć kopii zapasowej wysyłanej pocztą',
    recovery:
      'Nie można było dołączyć zaszyfrowanej kopii zapasowej, ponieważ co najmniej jeden element przekracza ustawiony limit rozmiaru załączników. Nie wysłano częściowej kopii. Wyeksportuj dane z aplikacji, zmniejsz rozmiar elementu lub poproś administratora serwera o zwiększenie limitu przed następną zaplanowaną próbą.',
  },
  'pt-BR': {
    subject: 'Backup de dados de {{date}}',
    part: '{{subject}} - Parte {{part}} de {{total}}',
    intro:
      'O backup criptografado dos dados de {{email}} está em anexo. Você pode importar o arquivo no Standard Red Notes para web ou desktop, ou usar o script de descriptografia offline disponível em standardnotes.com/offline.',
    fileAdvice:
      'Os backups diários contêm apenas arquivos TXT. Para se proteger de phishing, não abra outros tipos de arquivo e confira o conteúdo do TXT em um editor de texto antes de descriptografá-lo.',
    linkAdvice:
      'Este e-mail não contém links clicáveis. Confira o endereço do script acima e copie e cole o endereço manualmente no navegador.',
    disable:
      'Para desativar os backups diários imediatamente, desinstale ‘Daily Email Backups’ no menu de extensões do Standard Red Notes. Outra opção é responder a este e-mail com ‘Stop’. O cancelamento manual pode levar 72 horas ou mais.',
    failure: 'Não foi possível criar o backup por e-mail',
    recovery:
      'Não foi possível anexar o backup criptografado porque pelo menos um item excede o limite configurado para anexos. Nenhum backup parcial foi enviado. Exporte os dados pelo aplicativo, reduza o tamanho do item ou peça ao administrador do servidor para aumentar o limite antes da próxima tentativa agendada.',
  },
  'pt-PT': {
    subject: 'Cópia de segurança dos dados de {{date}}',
    part: '{{subject}} – Parte {{part}} de {{total}}',
    intro:
      'A cópia de segurança encriptada dos dados de {{email}} está em anexo. Pode importar o ficheiro na aplicação web ou de computador do Standard Red Notes, ou usar o script de desencriptação offline em standardnotes.com/offline.',
    fileAdvice:
      'As cópias diárias contêm apenas ficheiros TXT. Para se proteger de phishing, não abra outros tipos de ficheiro e verifique o conteúdo do TXT num editor de texto antes de o desencriptar.',
    linkAdvice:
      'Esta mensagem não contém ligações clicáveis. Verifique o endereço do script acima e copie-o manualmente para o navegador.',
    disable:
      'Para desativar de imediato as cópias diárias, desinstale «Daily Email Backups» no menu de extensões do Standard Red Notes. Em alternativa, responda a esta mensagem com «Stop». A desativação manual pode demorar 72 horas ou mais.',
    failure: 'Não foi possível criar a cópia de segurança por correio eletrónico',
    recovery:
      'Não foi possível anexar a cópia encriptada porque pelo menos um item excede o limite configurado para anexos. Não foi enviada nenhuma cópia parcial. Exporte os dados na aplicação, reduza o tamanho do item ou peça ao administrador do servidor para aumentar o limite antes da próxima tentativa agendada.',
  },
  ru: {
    subject: 'Резервная копия данных за {{date}}',
    part: '{{subject}} — часть {{part}} из {{total}}',
    intro:
      'Зашифрованная резервная копия данных для {{email}} приложена к этому письму. Импортируйте файл в веб-приложении или настольной версии Standard Red Notes либо воспользуйтесь скриптом для автономной расшифровки по адресу standardnotes.com/offline.',
    fileAdvice:
      'Ежедневные резервные копии отправляются только в виде файлов TXT. Чтобы защититься от фишинга, не открывайте файлы других типов и перед расшифровкой проверяйте содержимое TXT в текстовом редакторе.',
    linkAdvice:
      'В этом письме нет ссылок, по которым можно перейти нажатием. Проверьте указанный выше адрес скрипта и вручную скопируйте его в браузер.',
    disable:
      'Чтобы сразу отключить ежедневные резервные копии, удалите «Daily Email Backups» в меню расширений Standard Red Notes. Можно также ответить на письмо словом «Stop». Отключение вручную может занять 72 часа или больше.',
    failure: 'Не удалось создать резервную копию для отправки по почте',
    recovery:
      'Не удалось приложить зашифрованную резервную копию, поскольку хотя бы один элемент превышает установленное ограничение на размер вложений. Частичная копия не отправлена. Экспортируйте данные из приложения, уменьшите размер элемента или попросите администратора сервера увеличить лимит до следующей запланированной попытки.',
  },
  tr: {
    subject: '{{date}} tarihli veri yedeği',
    part: '{{subject}} - {{total}} bölümden {{part}}. bölüm',
    intro:
      '{{email}} için şifrelenmiş veri yedeği ektedir. Dosyayı Standard Red Notes web veya masaüstü uygulamasına aktarabilir ya da standardnotes.com/offline adresindeki çevrimdışı şifre çözme betiğini kullanabilirsiniz.',
    fileAdvice:
      'Günlük yedeklerde yalnızca TXT dosyaları gönderilir. Kimlik avına karşı başka türde dosyaları açmayın ve şifresini çözmeden önce TXT dosyasının içeriğini bir metin düzenleyicide doğrulayın.',
    linkAdvice:
      'Bu e-postada tıklanabilir bağlantı yoktur. Yukarıdaki betik adresini doğrulayıp tarayıcınıza elle kopyalayın.',
    disable:
      'Günlük yedekleri hemen kapatmak için Standard Red Notes uzantılar menüsünden ‘Daily Email Backups’ uzantısını kaldırın. Bu e-postaya ‘Stop’ yazarak da yanıt verebilirsiniz. Elle kapatma işlemi 72 saat veya daha uzun sürebilir.',
    failure: 'E-posta yedeğiniz oluşturulamadı',
    recovery:
      'En az bir öğe yapılandırılmış e-posta eki boyut sınırını aştığı için şifrelenmiş yedek eklenemedi. Kısmi yedek gönderilmedi. Uygulamadan verilerinizi dışa aktarın, öğenin boyutunu küçültün veya bir sonraki planlı denemeden önce sunucu yöneticinizden sınırı artırmasını isteyin.',
  },
  uk: {
    subject: 'Резервна копія даних за {{date}}',
    part: '{{subject}} — частина {{part}} з {{total}}',
    intro:
      'Зашифровану резервну копію даних для {{email}} додано до листа. Імпортуйте файл у вебверсії чи програмі Standard Red Notes для комп’ютера або скористайтеся сценарієм автономного розшифрування за адресою standardnotes.com/offline.',
    fileAdvice:
      'Щоденні резервні копії надсилаються лише у файлах TXT. Щоб захиститися від фішингу, не відкривайте файли інших типів, а перед розшифруванням перевіряйте вміст TXT у текстовому редакторі.',
    linkAdvice:
      'У цьому листі немає посилань, за якими можна перейти натисканням. Перевірте вказану вище адресу сценарію та вручну скопіюйте її в браузер.',
    disable:
      'Щоб одразу вимкнути щоденні копії, видаліть «Daily Email Backups» у меню розширень Standard Red Notes. Також можна відповісти на лист словом «Stop». Вимкнення вручну може тривати 72 години чи довше.',
    failure: 'Не вдалося створити резервну копію для надсилання поштою',
    recovery:
      'Не вдалося додати зашифровану резервну копію до листа, бо принаймні один елемент перевищує задане обмеження розміру вкладень. Часткову копію не надіслано. Експортуйте дані із програми, зменште розмір елемента або попросіть адміністратора сервера збільшити ліміт до наступної запланованої спроби.',
  },
  'zh-CN': {
    subject: '{{date}}的数据备份',
    part: '{{subject}}（共 {{total}} 部分，第 {{part}} 部分）',
    intro:
      '{{email}} 的加密数据备份见附件。您可以使用 Standard Red Notes 网页版或桌面版导入该文件，也可以使用 standardnotes.com/offline 上的离线解密脚本。',
    fileAdvice:
      '每日备份只发送 TXT 文件。为防范网络钓鱼，请勿打开其他类型的文件，解密前请先用文本编辑器检查 TXT 文件内容。',
    linkAdvice: '此邮件不包含可点击的链接。请核实上方的脚本地址，再手动将其复制并粘贴到浏览器中。',
    disable:
      '要立即停用每日备份，请在 Standard Red Notes 的扩展菜单中卸载“Daily Email Backups”。您也可以回复此邮件并发送“Stop”。人工停用可能需要 72 小时或更长时间。',
    failure: '无法创建邮件备份',
    recovery:
      '至少有一项内容超过了邮件附件的大小限制，因此无法附上加密备份。系统未发送部分备份。请从应用中导出数据、缩小该项内容，或请服务器管理员在下次计划尝试之前提高附件大小限制。',
  },
} satisfies Record<Exclude<EmailLocale, 'en-US' | 'en-GB'>, BackupEmailCopy>

export function backupEmailCopy(locale: EmailLocale): BackupEmailCopy | undefined {
  return locale === 'en-US' || locale === 'en-GB' ? undefined : COPY[locale]
}

export function interpolateBackupEmail(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (original, key: string) => values[key] ?? original)
}
