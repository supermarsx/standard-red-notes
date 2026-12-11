const backupDelivery = {
  nextcloudBackupDescription:
    'Envia cópias de segurança encriptadas de todas as notas para o teu servidor Nextcloud, com a periodicidade escolhida. O Nextcloud recebe apenas dados com encriptação de ponta a ponta. Usa a palavra-passe da tua conta para desencriptar e restaurar a cópia. As cópias são independentes da sincronização e exigem que o operador do servidor as ative.',
  nextcloudBackupSecurity: 'Requisito de segurança',
  nextcloudBackupSecurityTitle: 'É obrigatório usar HTTPS e uma palavra-passe de aplicação dedicada',
  nextcloudBackupSecurityDescription:
    'O servidor Standard Red Notes guarda a palavra-passe de aplicação que introduzires. Esta palavra-passe dá acesso aos teus ficheiros Nextcloud. As notas permanecem encriptadas de ponta a ponta. Quem controlar qualquer um dos servidores pode ver a palavra-passe de aplicação, as horas de envio e o tamanho das cópias. Usa uma palavra-passe de aplicação Nextcloud dedicada, com permissões limitadas, e mantém a palavra-passe de início de sessão privada. Revoga a palavra-passe de aplicação no Nextcloud para interromper os envios. Usa o URL base HTTPS final. Os redirecionamentos são rejeitados para proteger as tuas credenciais.',
  nextcloudBackupSignIn: 'Inicia sessão novamente antes de alterar as definições das cópias no Nextcloud.',
  nextcloudBackupLoadFailed:
    'Não foi possível carregar as definições ativas das cópias no Nextcloud. Nenhuma alteração foi efetuada.',
  nextcloudBackupRetry: 'Tentar carregar novamente as definições',
  nextcloudBackupUrl: 'URL do Nextcloud',
  nextcloudBackupUrlHelp: 'Endereço base da tua instância Nextcloud, por exemplo {{example}}.',
  nextcloudBackupAppPassword: 'Palavra-passe de aplicação',
  nextcloudBackupAppPasswordHelp:
    'Cria uma palavra-passe de aplicação dedicada no Nextcloud em Definições → Segurança → Dispositivos e sessões. Mantém a palavra-passe de início de sessão privada.',
  nextcloudBackupAppPasswordStored: 'Está guardada uma palavra-passe de aplicação.',
  nextcloudBackupAppPasswordMissing: 'Ainda não foi guardada nenhuma palavra-passe de aplicação.',
  nextcloudBackupAppPasswordKeep: 'Deixa em branco para manter a palavra-passe de aplicação atual',
  nextcloudBackupAppPasswordEnter: 'Introduz a palavra-passe de aplicação',
  nextcloudBackupFolder: 'Pasta',
  nextcloudBackupFolderHelp:
    'Pasta de destino opcional nos teus ficheiros Nextcloud, por exemplo {{example}}. Deixa em branco para enviar para a raiz da conta WebDAV.',
  nextcloudBackupFrequency: 'Frequência',
  nextcloudBackupFrequencyHelp: 'Com que frequência é enviada uma cópia de segurança.',
  nextcloudBackupFrequencySelect: 'Selecionar a frequência das cópias no Nextcloud',
  nextcloudBackupDisabled: 'Sem cópias no Nextcloud',
  nextcloudBackupUnsaved: 'Configuração por guardar.',
  nextcloudBackupSaving: 'A guardar…',
  nextcloudBackupSavedDisabled: 'Definições das cópias no Nextcloud guardadas. Os envios agendados estão desativados.',
  nextcloudBackupSavedEnabled: 'Definições das cópias no Nextcloud guardadas. Os envios agendados estão ativados.',
  nextcloudBackupSaveFailedDisabled:
    'A gravação parou na primeira definição que falhou. Os envios agendados continuam desativados. Corrige o erro e guarda novamente.',
  nextcloudBackupSaveFailedActive:
    'A gravação parou antes de alterar a configuração ativa. Corrige o erro e tenta novamente.',
  nextcloudBackupUpdateFailed: 'Não foi possível atualizar a definição das cópias no Nextcloud.',
  nextcloudBackupErrorInvalidUrl: 'Introduz um URL base válido do Nextcloud.',
  nextcloudBackupErrorHttps: 'As cópias no Nextcloud exigem HTTPS. O HTTP exporia a palavra-passe de aplicação.',
  nextcloudBackupErrorCredentialsInUrl:
    'Retira as credenciais do URL do Nextcloud e usa o campo da palavra-passe de aplicação.',
  nextcloudBackupErrorQueryOrFragment: 'Usa o URL base final do Nextcloud sem consulta nem fragmento.',
  nextcloudBackupErrorFolder:
    'Usa um caminho sem segmentos vazios, pontos (.), pontos duplos (..), barras invertidas ou caracteres de controlo.',
  nextcloudBackupErrorPasswordWhitespace:
    'Retira os espaços em branco no início ou no fim da palavra-passe de aplicação.',
  nextcloudBackupErrorMissingUrl: 'Introduz o URL base HTTPS final do Nextcloud antes de ativar as cópias.',
  nextcloudBackupErrorMissingPassword:
    'Introduz uma palavra-passe de aplicação Nextcloud dedicada com permissões limitadas antes de ativar as cópias.',
  reminderDeliveryTitle: 'Entrega de lembretes',
  reminderDeliveryDescription:
    'Quando chegar a hora de um lembrete, o servidor pode enviá-lo por WhatsApp, Telegram ou correio eletrónico. Os lembretes na aplicação mantêm a encriptação de ponta a ponta. Se a entrega estiver ativada, o servidor recebe em texto simples a hora e o texto de cada lembrete que criares ou atualizares. Desativa a entrega para deixares de partilhar novos lembretes. As notas permanecem encriptadas. O operador do servidor tem de ativar e configurar a entrega. Revogar o acesso da conta cancela os envios que ainda não chegaram a um fornecedor e apaga do servidor o histórico publicado e o destino guardado.',
  reminderDeliveryUnavailable: 'A entrega de lembretes está desativada neste servidor.',
  reminderDeliveryRevocationOnly:
    'O operador desativou novos envios. Ainda podes revogar o acesso abaixo para apagar os dados que o servidor consegue ler.',
  reminderDeliveryOptIn: 'Permitir a entrega de lembretes',
  reminderDeliveryOptInHelp:
    'Desativa esta opção para cancelar os envios pendentes e apagar do servidor o texto publicado, o histórico de entregas e o destino guardado. Os envios em curso têm de terminar antes de ser possível revogar o acesso.',
  reminderDeliveryChannel: 'Canal de entrega',
  reminderDeliveryPhone: 'Número de telefone',
  reminderDeliveryPhoneHelp:
    'Introduz o teu número de telefone em formato internacional, com o indicativo do país, por exemplo +15551234567.',
  reminderDeliveryTelegramId: 'ID da conversa no Telegram',
  reminderDeliveryTelegramHelp:
    'Introduz o ID numérico da conversa com o bot do Telegram do servidor. Envia uma mensagem ao bot e usa uma ferramenta como @userinfobot para obteres o ID.',
  reminderDeliveryEmail: 'Endereço de correio eletrónico',
  reminderDeliveryEmailHelp:
    'Os lembretes serão enviados para este endereço. Pode ser diferente do endereço da tua conta.',
  reminderDeliveryEnable: 'Ativar a entrega',
  reminderDeliveryEnableHelp: 'Envia os lembretes pelo canal escolhido quando chegar a hora.',
  reminderDeliveryPublished: 'Lembretes publicados para entrega',
  reminderDeliveryPublishedHelp: 'Estes lembretes estão atualmente partilhados com o servidor para entrega.',
  reminderDeliveryEmpty: 'Não há lembretes publicados para entrega.',
  reminderDeliveryDue: 'Data e hora: {{date}}',
  reminderDeliveryUnknownDate: 'Desconhecida',
  reminderDeliveryDelivered: 'Entregue',
  reminderDeliveryPending: 'Pendente',
  reminderDeliveryNeedsConfiguration: 'Configure um canal e um destino nas definições de entrega de lembretes.',
  reminderDeliveryAccountDisabled: 'A entrega de lembretes está desativada para a sua conta.',
  reminderDeliveryAwaitingProvider: 'A aguardar que o fornecedor de entrega aceite o lembrete.',
  reminderDeliveryRecipientRejected: 'O servidor de correio eletrónico não aceitou o destinatário.',
  reminderDeliveryProviderTimedOut: 'O fornecedor de entrega não respondeu a tempo.',
  reminderDeliveryProviderUnavailable: 'De momento, o servidor não consegue entregar lembretes através deste canal.',
  reminderDeliveryProviderHttpError: 'O fornecedor de entrega devolveu um erro (HTTP {{status}}).',
  reminderDeliveryAttemptFailed: 'A tentativa de entrega falhou.',
  reminderDeliveryOptInFailed: 'Não foi possível atualizar o acesso à entrega de lembretes.',
  reminderDeliverySaveFailed: 'Não foi possível guardar as definições de entrega de lembretes.',
  reminderDeliverySaved: 'Definições de entrega de lembretes guardadas.',
  reminderDeliveryDestinationRequired: 'Introduz um destino de entrega.',
  reminderDeliveryInvalidPhone: 'Introduz um número de telefone internacional válido, por exemplo +15551234567.',
  reminderDeliveryInvalidTelegram: 'Introduz um ID numérico de conversa no Telegram.',
  reminderDeliveryInvalidEmail: 'Introduz um endereço de correio eletrónico válido.',
}

export default backupDelivery
