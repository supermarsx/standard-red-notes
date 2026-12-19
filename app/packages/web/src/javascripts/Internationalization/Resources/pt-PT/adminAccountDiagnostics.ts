const adminAccountDiagnostics = {
  adminDiagAccountHeadingAccess: 'Conta e acesso',
  adminDiagAccountAccessDescription:
    'Quem é esta sessão e a que tem direito. Esta secção não recolhe endereço de e-mail, ID de conta, ID de sessão, ID de dispositivo nem endereço IP: um identificador não é um diagnóstico.',
  adminDiagAccountHeadingSpace: 'Espaço',
  adminDiagAccountSpaceDescription:
    'Quanto esta conta armazena e que espaço lhe resta: os itens, os ficheiros carregados e o total dos dois, mais a utilização do próprio navegador neste computador. O limite do servidor recusa carregamentos; o limite local pode remover a base de dados local. As linhas são medições; o veredicto sobre carregamentos está nos requisitos abaixo.',
  adminDiagAccountHeadingRequirements: 'Requisitos gerais para funcionar',
  adminDiagAccountRequirementsDescription:
    'O que tem de ser verdade para este utilizador, neste computador, agora, e o que deixa de funcionar quando cada linha falha. As pré-condições da instalação estão nas secções Ambiente e WebSocket.',
  adminDiagAccountSignedIn: 'Sessão iniciada',
  adminDiagAccountSignedInNote:
    'Facto local: este cliente tem um objeto de sessão. Não é o mesmo que «uma sessão aceite pelo servidor» nos requisitos abaixo, porque uma sessão pode existir localmente e ser rejeitada em todos os pedidos, que é o que significa um 401.',
  adminDiagAccountFirstParty: 'Servidor oficial',
  adminDiagAccountFirstPartyNote:
    'Indica se a conta usa um servidor Standard Notes oficial. É contexto, não um veredicto: noutros servidores as linhas de subscrição e de limite de ficheiros não podem ser lidas, por isso «não» explica essas linhas vazias.',
  adminDiagAccountClientAdmin: 'Função de administrador, segundo este cliente',
  adminDiagAccountClientAdminNote:
    'Limitado nos dois sentidos de propósito. A lista em cache do cliente e as funções da sessão no servidor podem divergir: uma função atribuída depois de a sessão ser criada não está na sessão, e uma função em cache pode ter sido revogada. A linha seguinte pergunta ao servidor.',
  adminDiagAccountServerAdmin: 'Função de administrador, segundo o servidor',
  adminDiagAccountServerAdminNote:
    'A resposta do próprio servidor ao pedido deste painel. Um 403 é conclusivo: o pedido foi autenticado e depois recusado pela função. Um 401 não diz nada sobre a função, porque o middleware de token entre serviços corre antes da verificação de função; por isso esta linha fica indeterminada. Confundir os dois é o beco sem saída mais comum nesta área.',
  adminDiagAccountRolesHeld: 'Funções desta conta',
  adminDiagAccountRolesHeldNote:
    'Não é uma leitura falhada: nada neste cliente produz a lista. O cliente só expõe `hasRole()` para um nome de cada vez, por isso nunca poderia indicar uma função desconhecida para esta versão. As linhas por função e a contagem de funções desconhecidas aparecem quando uma superfície fornecer os nomes. A linha acima, com a resposta do servidor, não é afetada.',
  adminDiagAccountRoleAdmin: 'Função: administrador',
  adminDiagAccountRoleAdminNote:
    'A função exigida por todos os endpoints deste painel. Sem ela, os endpoints de administração respondem 403 e o painel fica quase vazio; não altera a sincronização de notas.',
  adminDiagAccountRolePro: 'Função: utilizador completo',
  adminDiagAccountRoleProNote:
    'Acesso a todas as funcionalidades de utilizador, incluindo notas, ficheiros, cofres partilhados e editores incorporados.',
  adminDiagAccountRoleCore: 'Função: utilizador base',
  adminDiagAccountRoleCoreNote: 'Uma conta normal. A função habitual de um utilizador a quem não foi atribuída outra.',
  adminDiagAccountRoleVaults: 'Função: utilizador de cofres',
  adminDiagAccountRoleVaultsNote:
    'Cofres partilhados e colaboração. A colaboração também depende do interruptor por conta mais abaixo.',
  adminDiagAccountUnrecognisedRoles: 'Funções desconhecidas para esta versão',
  adminDiagAccountUnrecognisedRolesNote:
    'Contadas, nunca mostradas. Um nome de função fora das quatro conhecidas é texto do servidor de conteúdo desconhecido e pode ser um identificador. Uma função nova de um servidor mais recente aparece aqui como número.',
  adminDiagAccountSubscription: 'Subscrição',
  adminDiagAccountSubscriptionNote:
    'Um estado, nunca um identificador. «incluída nesta instalação» é o estado normal de uma conta auto-alojada: o servidor não guarda registo de subscrição e concede o plano na mesma. «nenhuma» não é uma falha: esta versão concede todas as funcionalidades e só o limite de ficheiros muda. «terminada» aparece como degradada porque um limite concedido pode ter desaparecido.',
  adminDiagAccountSubscriptionPlan: 'Plano de subscrição',
  adminDiagAccountSubscriptionPlanNote:
    'Comparado com os três planos que esta versão conhece; qualquer outro valor, incluindo um identificador, é recusado em vez de mostrado. O ID da subscrição nunca é recolhido.',
  adminDiagAccountSubscriptionEnds: 'Tempo até ao fim da subscrição',
  adminDiagAccountSubscriptionEndsNote:
    'Quanto tempo falta, não a data de fim. Uma data ligaria a conta a uma compra num relatório feito para ser partilhado.',
  adminDiagAccountFileAllowanceUsed: 'Limite de ficheiros do servidor utilizado',
  adminDiagAccountFileAllowanceUsedNote:
    'A parte do limite de ficheiros carregados em uso, por intervalo. O intervalo basta para saber se um carregamento vai ser recusado, e o tamanho exato dos ficheiros de uma pessoa não deve ir num relatório partilhado.',
  adminDiagAccountFileAllowance: 'Limite de ficheiros do servidor, MB inteiros',
  adminDiagAccountFileAllowanceNote:
    'O limite EFETIVO que o servidor de ficheiros aplicaria no próximo carregamento. A ausência da definição FILE_UPLOAD_BYTES_LIMIT nunca significou ausência de limite: aplica-se o valor do plano, ou ilimitado sem subscrição ativa. Arredondado para baixo, por isso 0 significa menos de 1 MB. -1 é o único valor ilimitado; 0 é um limite nulo que recusa todos os carregamentos. A origem do valor está na linha seguinte.',
  adminDiagAccountAllowanceOrigin: 'Origem do limite de ficheiros',
  adminDiagAccountAllowanceOriginNote:
    'Indica se o limite é uma definição da conta, o valor predefinido do plano ou o ilimitado para contas sem subscrição ativa. Um valor fixo do servidor, validado em vez de mostrado. «definido para esta conta» é uma decisão; «o predefinido do plano» é um teto que ninguém escolheu, e só o primeiro pode ser aumentado em Administração → Utilizadores sem mudar o plano. «não indicado» significa que o servidor não envia a origem.',
  adminDiagAccountFileBytes: 'Bytes de ficheiros no servidor, MB inteiros',
  adminDiagAccountFileBytesNote:
    'Bytes de ficheiros carregados por esta conta, arredondados para baixo. O conteúdo das notas não conta aqui, por isso um cofre grande sem anexos mostra 0.',
  adminDiagAccountItemBytes: 'Bytes de itens no servidor, MB inteiros',
  adminDiagAccountItemBytesNote:
    'As NOTAS: todos os itens sincronizados da conta (notas, etiquetas, estado de editores, chaves), somados pelo tamanho guardado de cada um e arredondados para baixo. Na maioria das contas é a maior parte do armazenamento. Calculado no servidor a partir da tabela de itens, sem contador que se desvie; itens eliminados ficam fora da soma. Não inclui revisões nem ficheiros carregados. 0 significa menos de 1 MB e uma linha vazia nunca é zero: a linha seguinte explica porquê.',
  adminDiagAccountItemUsageRead: 'Leitura da utilização de itens',
  adminDiagAccountItemUsageReadNote:
    'O que aconteceu quando este cliente pediu o valor acima. «não respondido por esta versão do servidor» é uma instalação anterior ao endpoint; «a leitura não chegou» é um sintoma a investigar; «não lido por este chamador» é uma lacuna do painel. Nenhum destes é zero nem significa que a conta não armazena nada.',
  adminDiagAccountItemCompleteness: 'Totalidade dos bytes de itens',
  adminDiagAccountItemCompletenessNote:
    'Indica se o valor cobre todos os itens. A coluna de tamanho aceita nulos porque foi acrescentada a uma tabela que já tinha dados, por isso alguns itens podem não ter tamanho registado e a soma seria um mínimo. É um booleano, não uma contagem, para não revelar quantos itens a pessoa tem. O recálculo de administração reescreve os tamanhos em falta.',
  adminDiagAccountTotalStorage: 'Armazenamento total da conta, MB inteiros',
  adminDiagAccountTotalStorageNote:
    'Tudo o que esta conta armazena no servidor: itens mais ficheiros carregados, arredondado para baixo. Calculado aqui porque as duas partes vêm de serviços diferentes. Fica vazio se faltar a parte dos itens, porque um «total» só com anexos estaria errado em quase toda a conta. A linha seguinte diz o que inclui.',
  adminDiagAccountTotalCoverage: 'O que o total inclui',
  adminDiagAccountTotalCoverageNote:
    'Que partes entram no total. «itens e ficheiros» é a resposta completa. «itens sem ficheiros» significa que a conta não tem ficheiros e o total continua completo; isto vem do censo de ficheiros e de um servidor que respondeu sem valor, nunca de uma leitura falhada. «só itens» significa que o total de ficheiros não está estabelecido e o valor é um mínimo.',
  adminDiagAccountLocalUsage: 'Utilização local, MB inteiros',
  adminDiagAccountLocalUsageNote:
    'O que o NAVEGADOR guarda para esta origem neste computador, segundo a mesma estimativa usada na secção Navegador. Não é comparável com o total do servidor: é a cache de um dispositivo, inclui outros dados da origem e o navegador arredonda-o por privacidade. Está aqui por causa do limite local do utilizador abaixo.',
  adminDiagAccountSoftCap: 'Limite indicativo de utilização local',
  adminDiagAccountSoftCapNote:
    'O limite indicativo do próprio utilizador para armazenamento local (Preferências → Armazenamento), em que 0 significa ilimitado. Não é uma quota e o navegador não o conhece. A quota real e o risco de remoção pertencem à secção Navegador.',
  adminDiagAccountSoftCapComparison: 'Utilização local face ao limite indicativo',
  adminDiagAccountSoftCapComparisonNote:
    'INDICATIVO e informativo mesmo quando excedido: este limite nunca bloqueia uma gravação nem uma sincronização. Há três respostas: um limite de 0 é o predefinido e significa que não há limite, o que se diz em vez de ficar vazio. «não indicado» fica reservado para um limite definido quando o navegador não indica a utilização local.',
  adminDiagAccountFileCensus: 'Ficheiros carregados nesta conta',
  adminDiagAccountFileCensusNote:
    'Um estado, nunca uma contagem, lido dos itens sincronizados deste cliente. É a evidência para interpretar um valor de utilização ausente: sem ficheiros, não há nada a medir; com ficheiros, um valor em falta significa que o registo de carregamentos se perdeu. «não carregado» é uma resposta própria, porque uma lista vazia tanto pode ser «nenhum» como «ainda não lido». Os ficheiros cuja chave falta não são contados.',
  adminDiagAccountSessionAccepted: 'Sessão aceite pelo servidor',
  adminDiagAccountSessionAcceptedNote:
    'Diferente de «Sessão iniciada» acima: essa diz que este cliente TEM uma sessão; esta diz que o servidor a aceitou. Um 401 prova que não aceitou e nada diz sobre a função. Um 403 prova que aceitou e recusou pela função, por isso esta linha fica OK quando a linha da função falha. Se falhar, todos os pedidos falham. Um pedido de administração pode passar pelo canal API_RPC do WebSocket, cuja credencial é capturada uma vez; uma sessão renovada depois pode ser recusada aí enquanto o HTTP funciona.',
  adminDiagAccountUploadRoom: 'Espaço para carregar um ficheiro',
  adminDiagAccountUploadRoomNote:
    'O único veredicto sobre os valores de Espaço acima. Se falhar, o servidor de ficheiros recusa novos carregamentos desta conta; os ficheiros existentes continuam legíveis e a sincronização de notas não é afetada. Um limite nulo («nenhum limite concedido») recusa tudo e aparece como falha. O servidor calcula o limite EFETIVO (predefinido do plano ou ilimitado), por isso esta linha resolve-se mesmo sem definição de limite. Fica indeterminada se faltar o total de utilização ou se o servidor for demasiado antigo.',
  adminDiagAccountLiveSync: 'Sincronização em tempo real desta conta',
  adminDiagAccountLiveSyncNote:
    'O interruptor por conta LIVE_SYNC_ENABLED, que um administrador pode desligar para UMA conta. Lido do endpoint de feature flags de administração como valor EFETIVO: uma flag não definida vale como ativada, tal como no servidor. Uma sessão sem função de administrador não o pode ler; a evidência alternativa é o transporte recusado com o código LIVE_SYNC_DISABLED. Quando está desligado, a sincronização de notas desta conta fica em HTTP; convites, API RPC, colaboração e ficheiros não são afetados.',
  adminDiagAccountCollaboration: 'Colaboração permitida para esta conta',
  adminDiagAccountCollaborationNote:
    'O interruptor por conta COLLABORATION_ENABLED, lido do endpoint de feature flags de administração. Quando está desligado, os cofres partilhados e a edição colaborativa são recusados só para esta conta. É diferente da linha de direito do cliente abaixo; qualquer um dos dois basta para impedir a colaboração. Uma flag não definida vale como ativada. Vazio significa que a leitura não ocorreu ou não chegou, na maioria dos casos porque a sessão não é de administrador, o que não é uma falha.',
  adminDiagAccountSharedVaults: 'Cofres partilhados disponíveis neste cliente',
  adminDiagAccountSharedVaultsNote:
    'A verificação que ESTE CLIENTE faz antes de oferecer cofres partilhados. Informativo de propósito: muitas contas saudáveis não têm este direito. Com «sem direito», o cliente não mostra cofres partilhados nem colaboração, seja qual for a configuração do servidor.',
  adminDiagAccountUnconsumable: 'Operações que este cliente não consegue usar',
  adminDiagAccountUnconsumableNote:
    'Operações anunciadas para as quais esta versão do cliente não tem tratamento, contadas e nunca nomeadas. Se não for zero, nada no servidor ajuda; antigamente, uma operação desconhecida no handshake passava sincronização, colaboração, RPC e convites para HTTP. As operações negociadas estão na tabela da secção WebSocket.',
  adminDiagAccountProtocolVersion: 'Versão do protocolo de sincronização do servidor',
  adminDiagAccountProtocolVersionNote:
    'Apenas contexto para a linha acima. Uma versão inesperada não estraga nada por si; o que tem consequências é o número de operações que o cliente não consegue usar.',
  adminDiagAccountValueSignedIn: 'sessão iniciada',
  adminDiagAccountValueSignedOut: 'sessão terminada',
  adminDiagAccountValueBelievedHeld: 'considerada atribuída',
  adminDiagAccountValueNotBelievedHeld: 'considerada não atribuída',
  adminDiagAccountValueHeld: 'atribuída',
  adminDiagAccountValueNotHeld: 'não atribuída',
  adminDiagAccountValueConfirmed: 'confirmada pelo servidor',
  adminDiagAccountValueRefused403: 'recusada pelo servidor (403)',
  adminDiagAccountValueRoleUnauthenticated401: 'não estabelecida: o pedido não foi autenticado (401)',
  adminDiagAccountValueRoleNoEndpoint404: 'não estabelecida: esta versão não tem endpoint de administração (404)',
  adminDiagAccountValueReadFailed: 'não estabelecida: a leitura falhou',
  adminDiagAccountValueNeverCompleted: 'não estabelecida: o pedido nunca terminou',
  adminDiagAccountValueAccepted: 'aceite',
  adminDiagAccountValueAcceptedRoleRefused: 'aceite (recusada pela função, não pela autenticação)',
  adminDiagAccountValueRejected401: 'rejeitada (401)',
  adminDiagAccountValueNoRoute: 'não estabelecida: a rota não existe nesta versão',
  adminDiagAccountValueSubscriptionActive: 'ativa',
  adminDiagAccountValueSubscriptionIncluded: 'incluída nesta instalação',
  adminDiagAccountValueSubscriptionCancelled: 'cancelada, ativa até terminar',
  adminDiagAccountValueSubscriptionEnded: 'terminada',
  adminDiagAccountValueSubscriptionOffline: 'apenas subscrição offline',
  adminDiagAccountValueAlreadyEnded: 'já terminou',
  adminDiagAccountValueQuotaUnlimited: 'sem limite definido',
  adminDiagAccountValueQuotaRoom: 'há espaço',
  adminDiagAccountValueQuotaNearlyFull: 'quase cheio',
  adminDiagAccountValueQuotaExhausted: 'no limite ou acima',
  adminDiagAccountValueQuotaNoAllowance: 'nenhum limite concedido',
  adminDiagAccountValueNotReadByCaller: 'não lido por este chamador',
  adminDiagAccountValueNotAnsweredByBuild: 'não respondido por esta versão do servidor',
  adminDiagAccountValueReadDidNotArrive: 'a leitura não chegou',
  adminDiagAccountValueAdminOnly: 'só legível por uma sessão de administrador',
  adminDiagAccountValueEveryItemMeasured: 'todos os itens medidos',
  adminDiagAccountValueSomeItemsUnmeasured: 'alguns itens sem medição',
  adminDiagAccountValueNoCap: 'sem limite',
  adminDiagAccountValueNoCapToExceed: 'sem limite a exceder',
  adminDiagAccountValueOverCap: 'acima do limite',
  adminDiagAccountValueWithinCap: 'dentro do limite',
  adminDiagAccountValueLiveSyncRefused: 'desativada (recusada no canal de sincronização)',
  adminDiagAccountValueEntitled: 'com direito',
  adminDiagAccountValueNotEntitled: 'sem direito',
  adminDiagAccountEvidenceCachedRoles: 'a lista de funções em cache deste cliente',
  adminDiagAccountEvidenceServerRoles: 'as funções da sessão no servidor',
  adminDiagAccountEvidenceRoleNames:
    'Nada neste cliente produz a lista de nomes de funções, por isso não há nada a esperar e nada falhou. A função de administrador é estabelecida pela linha acima, que pergunta ao servidor.',
  adminDiagAccountEvidenceNoSubscription: 'Esta conta não tem uma subscrição online.',
  adminDiagAccountEvidenceIncludedPlan:
    'O plano desta conta está incluído na instalação: o servidor não guarda registo de subscrição, por isso não há data de fim.',
  adminDiagAccountFindingAdminRoleTitle: 'Esta sessão não tem a função de administrador',
  adminDiagAccountFindingAdminRoleDetail:
    'O endpoint de administração respondeu 403, o que só acontece depois de o pedido ser autenticado. A sessão está bem e falta-lhe a FUNÇÃO, normalmente porque a função foi atribuída depois de a sessão ser criada. Por isso grande parte deste painel está vazia.',
  adminDiagAccountFindingSpaceReadFailedTitle: 'Os valores de espaço desta conta foram pedidos e não chegaram',
  adminDiagAccountFindingSpaceReadFailedDetail:
    'As linhas acima estão vazias porque a leitura FALHOU: nenhuma resposta chegou, ou o cliente relançou um erro. Um servidor que responde sem valor é outro estado, indicado à parte. Estes dois valores são DEFINIÇÕES da conta servidas pelo serviço de autenticação, por isso a falha aponta para a sessão ou para esse serviço, não para o servidor de ficheiros. Não é evidência sobre anexos; para isso, veja as linhas de ficheiros em Base de dados e comunicações internas.',
  adminDiagAccountFindingUsageUnrecordedTitle: 'Esta conta tem ficheiros e o servidor não indica a sua utilização',
  adminDiagAccountFindingUsageUnrecordedDetail:
    'A leitura terminou sem valor: o caminho do pedido está bem e falta o registo. FILE_UPLOAD_BYTES_USED é escrito pelo worker de autenticação após cada carregamento bem-sucedido, por isso uma conta com ficheiros e sem valor indica que essas escritas não chegaram, normalmente porque um worker não está a consumir a fila. O motivo exato não é estabelecido aqui. Degradado, não em falha: os carregamentos não são recusados, mas a quota não pode ser aplicada nem avisada.',
  adminDiagAccountFindingNothingToReportTitle: 'Ainda não há utilização de ficheiros a indicar nesta conta',
  adminDiagAccountFindingNothingToReportDetail:
    'A leitura terminou sem valor e esta conta não tem ficheiros, por isso não há nada a medir. FILE_UPLOAD_BYTES_USED só existe após o primeiro carregamento bem-sucedido. É o estado normal de uma conta que nunca carregou nada e não é uma falha da instalação, da sessão nem do canal de ficheiros.',
  adminDiagAccountFindingFigureUnexplainedTitle:
    'O servidor não indicou valores de espaço e não se sabe se isso é esperado',
  adminDiagAccountFindingFigureUnexplainedDetail:
    'A leitura terminou sem valor. Se isso é normal depende de a conta já ter carregado ficheiros, e o cliente ainda não sabe: os itens ainda estão a carregar, por isso uma lista vazia significa «ainda não lido». Execute novamente o diagnóstico quando a aplicação terminar de carregar. Fica indeterminado para não esconder uma perda real de registos de carregamento.',
  adminDiagAccountFindingAllowanceUnreportedTitle: 'A utilização desta conta é indicada e o limite não',
  adminDiagAccountFindingAllowanceUnreportedDetail:
    'A leitura trouxe o total de utilização mas não o limite: o servidor não calcula o limite efetivo, e a definição FILE_UPLOAD_BYTES_LIMIT falta legitimamente na maioria das contas. Não é uma falha e nada é recusado: o emissor de tokens de carregamento continua a usar o valor do plano ou ilimitado. Perde-se o veredicto de espaço nos requisitos abaixo, que fica indeterminado.',
  adminDiagAccountFindingSpaceNotReadTitle: 'Este chamador não pediu os valores de espaço desta conta',
  adminDiagAccountFindingSpaceNotReadDetail:
    'As linhas acima estão vazias porque ninguém as pediu. É uma lacuna do CHAMADOR, não da instalação; o separador de diagnóstico lê ambos os valores das definições de subscrição da própria sessão, sem identificadores de conta. Um teste ou outro chamador sem esses valores mostra este aviso. Trate as linhas de Espaço como não lidas, nunca como zero.',
  adminDiagAccountFindingStorageEndpointAbsentTitle: 'Esta versão do servidor não indica quanto esta conta armazena',
  adminDiagAccountFindingStorageEndpointAbsentDetail:
    'O pedido de utilização de itens terminou e o servidor respondeu que essa rota não existe. É uma instalação ANTERIOR a este valor, não uma falha: nada está estragado nem é recusado. Falta saber quanto a conta armazena; as linhas de ficheiros só cobrem anexos, por isso uma conta só com notas parece vazia. Atualizar o servidor resolve sem migração nem configuração, porque o total é calculado a partir da tabela de itens em cada pedido.',
  adminDiagAccountFindingStorageReadFailedTitle: 'Não foi possível ler o total de itens guardados desta conta',
  adminDiagAccountFindingStorageReadFailedDetail:
    'As linhas acima estão vazias porque a leitura FALHOU: nenhuma resposta chegou, ou o cliente relançou um erro. Um servidor sem a rota responde, e isso é indicado à parte. O valor é servido pelo servidor de SINCRONIZAÇÃO com as credenciais da sessão, por isso a falha aponta para esse serviço ou para a sessão. Não é evidência sobre as notas: a sincronização pode estar saudável. Trate o total como não lido, nunca como zero.',
  adminDiagAccountFindingStorageNotReadTitle: 'Este chamador não perguntou quanto esta conta armazena',
  adminDiagAccountFindingStorageNotReadDetail:
    'As linhas de itens estão vazias porque ninguém perguntou. É uma lacuna do CHAMADOR, não da instalação: o separador de diagnóstico lê o valor a partir dos itens da própria sessão, sem identificadores de conta. Um teste ou outro chamador sem esse valor mostra este aviso.',
  adminDiagAccountFindingStoragePartialTitle: 'O total de itens é um mínimo: alguns itens não têm tamanho registado',
  adminDiagAccountFindingStoragePartialDetail:
    'A leitura trouxe um valor, mas o servidor indicou que alguns itens não têm tamanho registado: a coluna aceita nulos e foi acrescentada a uma tabela que já tinha dados. Esses itens ocupam espaço real que a soma não vê, por isso o total é um mínimo. Degradado, não em falha: nada é recusado e nenhum dado está em risco. O recálculo de quota de administração desta conta reescreve os tamanhos, e depois esta linha mostra «todos os itens medidos».',
  adminDiagAccountFindingSignedOutTitle: 'Não há sessão de conta neste cliente',
  adminDiagAccountFindingSignedOutDetail:
    'Nada sincroniza, nenhum ficheiro está acessível e todas as secções que dependem do servidor estão vazias porque o pedido nunca foi feito. Os veredictos do resto do painel descrevem uma sessão ausente, não uma instalação avariada.',
  adminDiagAccountFindingQuotaExhaustedTitle: 'Esta conta não tem espaço para carregar ficheiros',
  adminDiagAccountFindingQuotaExhaustedDetail:
    'O servidor recusa carregamentos desta conta. Os ficheiros existentes não correm risco e a sincronização de notas não é afetada, por isso o único sintoma é a falha dos anexos, muitas vezes confundida com um problema de transporte.',
  adminDiagAccountFindingQuotaNearTitle: 'Esta conta está perto do limite de ficheiros',
  adminDiagAccountFindingQuotaNearDetail:
    'Ainda há espaço e nada falha. Este aviso serve para chegar ANTES do primeiro carregamento recusado, quando a correção ainda é fácil.',
  adminDiagAccountFindingLiveSyncDisabledTitle: 'A sincronização em tempo real está desativada nesta conta',
  adminDiagAccountFindingLiveSyncDisabledDetail:
    'Não é um erro de configuração: um administrador desligou a sincronização em tempo real desta conta, por isso as notas desta conta sincronizam por HTTP enquanto convites, API RPC, colaboração e ficheiros continuam no WebSocket. Volte a ativá-la em Administração → Utilizadores → Sincronização em tempo real (LIVE_SYNC_ENABLED); aplica-se de imediato, sem reiniciar. Não há indicação de esforço porque nenhuma descreve um interruptor por conta.',
  adminDiagAccountFindingClientGapTitle: 'O servidor anuncia operações que esta versão do cliente não consegue usar',
  adminDiagAccountFindingClientGapDetail:
    'As duas listas divergem num sentido que só uma nova versão do cliente resolve. As operações são contadas e não nomeadas: esta versão não as conhece e não pode garantir o conteúdo dos nomes.',
  adminDiagAccountRemedySignedOutSummary:
    'Não há sessão de conta neste cliente, por isso nada sincroniza e nada deste ecrã que venha do servidor pode ser preenchido. Inicie sessão.',
  adminDiagAccountRemedySignedOutStepSignIn:
    'Inicie sessão. Até lá, as notas ficam só neste navegador e as secções que dependem do servidor ficam vazias porque o pedido nunca foi feito, não porque algo esteja avariado.',
  adminDiagAccountRemedySignedOutStepCookies:
    'Se o início de sessão parecer funcionar e esta linha continuar sem sessão, veja a secção Navegador: cookies bloqueados impedem manter a sessão, sem erro visível.',
  adminDiagAccountRemedySignedOutBecause:
    'Este cliente não tem sessão de conta, a pré-condição de que tudo o resto neste painel depende.',
  adminDiagAccountRemedyAdminRoleSummary:
    'O servidor autenticou esta sessão e recusou-a pela função de administrador. Atribua a função à conta e termine e volte a iniciar sessão: uma sessão existente mantém as funções com que foi criada.',
  adminDiagAccountRemedyAdminRoleStepResignIn:
    'Termine e volte a iniciar sessão. Se a função foi atribuída depois de a sessão ser criada, é tudo o que é preciso.',
  adminDiagAccountRemedyAdminRoleStepGrant:
    'Se não resolver, a conta não tem a função. Atribua-a a partir de outra conta de administrador e volte a iniciar sessão nesta.',
  adminDiagAccountRemedyAdminRoleStepNoConfig:
    'Não procure um problema de configuração. O pedido chegou ao servidor, foi autenticado e recusado na autorização: é um facto sobre esta conta, não sobre a instalação.',
  adminDiagAccountRemedyAdminRoleBecause403:
    'O endpoint de administração respondeu 403, o que só faz depois da autenticação e quando o requerente não tem a função de administrador.',
  adminDiagAccountRemedyAdminRoleBecause401:
    'Um 401 significaria o contrário e é indicado à parte, porque a verificação de função não chega a correr.',
  adminDiagAccountRemedySpaceReadFailedSummary:
    'Não chegou resposta para os valores de ficheiros desta conta. São definições da conta servidas pelo serviço de AUTENTICAÇÃO, por isso a falha aponta para esse serviço ou para esta sessão, não para o servidor de ficheiros.',
  adminDiagAccountRemedySpaceReadFailedStepBackend:
    'Veja a secção Base de dados e comunicações internas. Um serviço de autenticação sem resposta, ou com a base de dados em falha, aparece aí.',
  adminDiagAccountRemedySpaceReadFailedStepSession:
    'Verifique esta sessão no bloco Conta e acesso: uma sessão que o servidor não aceita também não consegue ler as suas definições.',
  adminDiagAccountRemedySpaceReadFailedStepFiles:
    'Não investigue o canal de ficheiros por causa disto. Uma instalação com transferências avariadas pode indicar estes valores, e o contrário também acontece.',
  adminDiagAccountRemedySpaceReadFailedStepReread:
    'Trate as linhas de Espaço como não lidas, nunca como zero. Atualize este painel depois de corrigir a causa.',
  adminDiagAccountRemedySpaceReadFailedBecause:
    'A leitura foi tentada e não chegou resposta: o pedido não terminou ou o cliente relançou um erro. Um servidor que responde sem valor é outro estado.',
  adminDiagAccountRemedyUsageUnrecordedSummary:
    'O pedido funciona e falta o registo. FILE_UPLOAD_BYTES_USED é escrito pelo worker de autenticação após cada carregamento, por isso ficheiros sem valor indicam escritas perdidas, normalmente um worker que não consome a fila.',
  adminDiagAccountRemedyUsageUnrecordedStepQueue:
    'Verifique primeiro a fila de eventos. A secção Base de dados e comunicações internas indica se o gateway interno consome a mesma fila que os workers; nesse caso, cerca de quatro em cada cinco mensagens vão para o consumidor errado.',
  adminDiagAccountRemedyUsageUnrecordedStepWorker:
    'Confirme que o worker de autenticação está a correr e a consumir. Daqui, um worker ativo que não consome parece igual a um parado.',
  adminDiagAccountRemedyUsageUnrecordedStepRecalculate:
    'Quando as escritas voltarem a chegar, recalcule a utilização desta conta em Administração → Utilizadores. O total é acumulado e não se corrige sozinho.',
  adminDiagAccountRemedyUsageUnrecordedStepUploads:
    'Os carregamentos continuam a funcionar. Sem o valor, a quota não pode ser aplicada nem avisada.',
  adminDiagAccountRemedyUsageUnrecordedBecauseMeasured:
    'Há dois factos medidos: esta conta tem pelo menos um ficheiro e o servidor respondeu sem valor de utilização.',
  adminDiagAccountRemedyUsageUnrecordedBecauseCause:
    'O motivo, nunca escrito ou perdido depois, não é estabelecido neste ecrã; por isso os passos começam pela causa mais comum em vez de a afirmar.',
  adminDiagAccountRemedyNothingToReportSummary:
    'Não é preciso fazer nada. Esta conta nunca carregou ficheiros, por isso não tem valor de utilização: FILE_UPLOAD_BYTES_USED só existe após o primeiro carregamento bem-sucedido.',
  adminDiagAccountRemedyNothingToReportBecauseRead:
    'A leitura terminou sem valor e os itens deste cliente não incluem ficheiros desta conta.',
  adminDiagAccountRemedyNothingToReportBecauseNotFault:
    'É indicado apenas para que as linhas vazias não pareçam uma leitura falhada. Não é uma falha da instalação, da sessão nem do canal de ficheiros.',
  adminDiagAccountRemedyFigureUnexplainedSummary:
    'Atualize este painel quando a aplicação terminar de carregar. Ainda não se sabe se a conta já carregou ficheiros, porque os itens ainda estão a carregar e uma lista vazia significa «não lido».',
  adminDiagAccountRemedyFigureUnexplainedStepWait:
    'Aguarde que a aplicação termine o carregamento inicial e prima Atualizar neste painel. O resultado resolve-se sozinho.',
  adminDiagAccountRemedyFigureUnexplainedStepNoChange:
    'Não altere nada com base nesta linha. Fica indeterminada para não esconder uma perda real de registos de carregamento.',
  adminDiagAccountRemedyFigureUnexplainedBecause:
    'A leitura terminou sem valor e o censo de ficheiros indicou «não carregado».',
  adminDiagAccountRemedyAllowanceUnreportedSummary:
    'Este servidor não calcula o limite EFETIVO de ficheiros, por isso não há teto para comparar com a utilização. Um servidor mais recente indica-o; nada é recusado por isso.',
  adminDiagAccountRemedyAllowanceUnreportedStepUpgrade:
    'Instale uma versão do servidor que calcule o limite efetivo. A definição FILE_UPLOAD_BYTES_LIMIT falta legitimamente na maioria das contas.',
  adminDiagAccountRemedyAllowanceUnreportedStepNoLimit:
    'Não defina um limite por conta só para preencher esta linha: isso muda a política da conta. O emissor de tokens já aplica o valor do plano ou ilimitado.',
  adminDiagAccountRemedyAllowanceUnreportedStepHeadroom:
    'Até lá, o veredicto de espaço nos requisitos fica indeterminado. Só uma tentativa de carregamento o estabelece.',
  adminDiagAccountRemedyAllowanceUnreportedBecause:
    'A leitura trouxe o total de utilização sem limite: é um servidor que não calcula o valor efetivo, não uma conta sem limite.',
  adminDiagAccountRemedySpaceNotReadSummary:
    'Ninguém pediu estes valores. É uma lacuna do CHAMADOR, não da instalação, e não é o estado do separador de diagnóstico, que os lê das definições de subscrição da própria sessão.',
  adminDiagAccountRemedySpaceNotReadStepUnread: 'Trate as linhas de Espaço como não lidas, nunca como zero.',
  adminDiagAccountRemedySpaceNotReadStepClient:
    'Se for o separador de diagnóstico e não um teste, é um defeito do cliente: a leitura não chegou à secção. Atualize o cliente.',
  adminDiagAccountRemedyCallerNotAttemptedBecause:
    'O chamador indicou `not-attempted` explicitamente, por isso isto descreve o chamador e não é uma dedução a partir do silêncio.',
  adminDiagAccountRemedyStorageEndpointAbsentSummary:
    'Esta versão do servidor não tem rota para o total de itens guardados. Atualizar o servidor resolve sem migração nem configuração: o total é calculado a partir da tabela de itens em cada pedido.',
  adminDiagAccountRemedyStorageEndpointAbsentStepUpgrade:
    'Instale uma versão mais recente do servidor. Nada está avariado: a sincronização, os carregamentos e as outras linhas não são afetados.',
  adminDiagAccountRemedyStorageEndpointAbsentStepNotEmpty:
    'Não interprete as linhas vazias como uma conta vazia: nesta versão as linhas de ficheiros só cobrem anexos.',
  adminDiagAccountRemedyStorageEndpointAbsentStepNoConfig:
    'Não há nada a configurar nem a reiniciar. A rota existe na imagem ou não existe.',
  adminDiagAccountRemedyStorageEndpointAbsentBecause:
    'O pedido de utilização de itens terminou e o servidor respondeu que a rota não existe: a instalação é anterior a este valor.',
  adminDiagAccountRemedyStorageReadFailedSummary:
    'Não chegou resposta para o total de itens guardados. O valor é servido pelo servidor de SINCRONIZAÇÃO com as credenciais desta sessão, por isso a falha aponta para esse serviço ou para a sessão.',
  adminDiagAccountRemedyStorageReadFailedStepBackend:
    'Veja a secção Base de dados e comunicações internas. Um serviço de sincronização sem resposta aparece aí.',
  adminDiagAccountRemedyStorageReadFailedStepSession:
    'Verifique esta sessão no bloco Conta e acesso. Uma sessão que o servidor não aceita também não consegue ler os seus itens.',
  adminDiagAccountRemedyStorageReadFailedStepNotes:
    'Não interprete isto como evidência sobre as notas: a sincronização pode estar saudável enquanto esta leitura falha.',
  adminDiagAccountRemedyStorageReadFailedStepUnread: 'Trate o total como não lido, nunca como zero.',
  adminDiagAccountRemedyStorageReadFailedBecause:
    'Nenhuma resposta chegou: o pedido não terminou ou o cliente relançou um erro. Um servidor sem a rota responde, e isso é indicado à parte.',
  adminDiagAccountRemedyStorageNotReadSummary:
    'Ninguém perguntou quanto esta conta armazena. É uma lacuna do CHAMADOR, não da instalação: o separador de diagnóstico lê o valor dos itens da própria sessão, sem identificadores de conta.',
  adminDiagAccountRemedyStorageNotReadStepUnread: 'Trate as linhas de itens como não lidas, nunca como zero.',
  adminDiagAccountRemedyStorageNotReadStepClient:
    'Se for o separador de diagnóstico e não um teste, é um defeito do cliente: a leitura não chegou à secção. Atualize o cliente.',
  adminDiagAccountRemedyStoragePartialSummary:
    'Alguns itens desta conta não têm tamanho registado, por isso todos os valores derivados da soma, incluindo o total, são mínimos. Recalcular a utilização desta conta preenche os tamanhos em falta.',
  adminDiagAccountRemedyStoragePartialStepRecalculate:
    'Execute o recálculo de quota desta conta em Administração → Utilizadores. Aplica-se de imediato e não exige reiniciar.',
  adminDiagAccountRemedyStoragePartialStepExpect:
    'Depois, a linha acima deve mostrar «todos os itens medidos» e o total vai SUBIR: os itens não medidos ocupam espaço real.',
  adminDiagAccountRemedyStoragePartialStepSafe:
    'Entretanto nada é recusado e nenhum dado está em risco. Só o número está errado.',
  adminDiagAccountRemedyStoragePartialBecauseReported:
    'A leitura trouxe um valor e o servidor indicou que alguns itens desta conta não têm tamanho registado.',
  adminDiagAccountRemedyStoragePartialBecauseMigration:
    'A coluna de tamanho aceita nulos e foi acrescentada a uma tabela que já tinha dados, por isso os itens antigos não têm tamanho. É a causa habitual e não é uma falha.',
  adminDiagAccountRemedyQuotaExhaustedSummary:
    'Esta conta está no limite de ficheiros do servidor ou acima, por isso os novos carregamentos são recusados. A sincronização de notas não é afetada.',
  adminDiagAccountRemedyQuotaNearSummary:
    'Esta conta está perto do limite de ficheiros do servidor. Os carregamentos começam a ser recusados no limite; nada mais muda.',
  adminDiagAccountRemedyQuotaStepDelete:
    'Elimine anexos de que a conta já não precisa ou retire-os do servidor. A utilização mede os bytes dos ficheiros carregados, não o conteúdo das notas.',
  adminDiagAccountRemedyQuotaStepRaise:
    'Aumente o limite desta conta em Administração → Utilizadores. É uma definição por conta, aplica-se de imediato e não exige reiniciar; -1 é o único valor ilimitado.',
  adminDiagAccountRemedyQuotaExhaustedStepExpect:
    'Os carregamentos falham até a utilização descer abaixo do limite. Os ficheiros existentes continuam legíveis e não correm risco.',
  adminDiagAccountRemedyQuotaNearStepExpect:
    'Ainda há espaço e nada falha. Este aviso chega antes do primeiro carregamento recusado.',
  adminDiagAccountRemedyQuotaExhaustedBecause:
    'Os bytes utilizados indicados estão no limite indicado para esta conta ou acima.',
  adminDiagAccountRemedyQuotaNearBecause:
    'Os bytes utilizados indicados estão em {{percent}}% ou mais do limite indicado para esta conta.',
  adminDiagAccountRemedyQuotaBecauseBuckets:
    'Os dois valores são indicados por intervalo e em MB inteiros: o diagnóstico precisa da ordem de grandeza, não do tamanho exato dos ficheiros de uma pessoa.',
}

export default adminAccountDiagnostics
