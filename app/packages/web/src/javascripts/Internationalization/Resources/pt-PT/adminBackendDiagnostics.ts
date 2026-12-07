const adminBackendDiagnostics = {
  adminDiagBackendReadHeading: 'Leitura do endpoint de estado',
  adminDiagBackendReadDescription:
    'Indica se esta secção tem dados e, quando não tem, porquê. Esta secção não faz medições próprias: lê as sondas que o endpoint de estado de administração já executou, para que abrir um painel de diagnóstico não acrescente seis sondas de prontidão a uma implementação que já está com dificuldades.',
  adminDiagBackendEndpointLabel: 'Endpoint de estado de administração',
  adminDiagBackendEndpointNote:
    'Indica se chegou de facto o payload que todas as outras linhas desta secção leem. É a primeira linha de propósito: uma secção cheia de "não comunicado" pode significar duas coisas completamente diferentes, e é esta linha que diz qual. Uma leitura que nunca aconteceu é indicada como indeterminada, nunca como falha.',
  adminDiagBackendEndpointValue401: 'respondeu com 401; dados de estado indisponíveis',
  adminDiagBackendEndpointValue403: 'respondeu com 403; dados de estado indisponíveis',
  adminDiagBackendEndpointValue502: 'o proxy respondeu HTTP 502; a aplicação ou o backend podem estar em baixo',
  adminDiagBackendValueAnswered: 'respondeu',
  adminDiagBackendValueDidNotAnswer: 'não respondeu',
  adminDiagBackendFailureLabel: 'Motivo da falha da leitura',
  adminDiagBackendFailureNote:
    'Um de cinco códigos fechados, classificado pela mesma função que o relatório copiável do painel Servidor usa, para que os dois nunca discordem sobre o motivo de uma falha. O TEXTO do erro nunca é mostrado nem incluído no relatório: interpola o que quer que o pedido tenha lançado, e é por aí que um endereço chega a um diagnóstico. Um 401 ou um 403 é indicado como informativo e não como falha — uma resposta de permissões não implica os serviços.',
  adminDiagBackendFailureNothingEvidence:
    'O endpoint de estado respondeu, por isso não há nenhuma falha cujo motivo esta linha tenha de indicar.',
  adminDiagBackendUnreadableTitle: 'Não foi possível ler o endpoint de estado de administração',
  adminDiagBackendUnreadableDetail:
    'Por consequência, todas as linhas abaixo mostram "não comunicado". É o painel a dizer que não sabe — não que a base de dados, a cache ou algum serviço tenham respondido mal. São afirmações substancialmente diferentes, e foi por confundi-las que um único 401 chegou a produzir um relatório que parecia dizer que o servidor tinha recusado todas as capacidades.',
  adminDiagBackendReadSummaryBadGateway:
    'O proxy respondeu HTTP 502 (Bad Gateway). A aplicação ou o backend podem estar em baixo, a reiniciar ou inacessíveis a partir do proxy inverso. Um host ou porta upstream errados podem causar a mesma resposta; isto não prova que a base de dados esteja em baixo.',
  adminDiagBackendReadSummaryUnauthorized:
    'O endpoint de estado respondeu 401. Esta sessão não está autenticada nele, por isso esta secção inteira não tem dados — o que NÃO significa que os serviços estejam em baixo.',
  adminDiagBackendReadSummaryForbidden:
    'O endpoint de estado respondeu 403. Exige a função de administrador e esta conta não a tem, por isso esta secção inteira não tem dados — o que NÃO significa que os serviços estejam em baixo.',
  adminDiagBackendReadSummaryNotFound:
    'Esta versão do gateway não tem endpoint de estado de administração, por isso nada desta secção pode ser lido. Só a atualização da imagem do servidor muda isto.',
  adminDiagBackendReadSummaryUnreachable:
    'Não foi de todo possível contactar o endpoint de estado. É o gateway que o serve que deve ser verificado e, até ele responder, nada nesta secção se sabe, num sentido ou noutro.',
  adminDiagBackendReadSummaryOther:
    'A leitura do estado falhou por um motivo que esta versão não classifica. Nada nesta secção é conhecido; volte a ler antes de alterar o que quer que seja.',
  adminDiagBackendReadStepBadGatewayContainers:
    'Verifique se os contentores da aplicação e do servidor estão em execução ou a reiniciar e leia os respetivos registos de arranque.',
  adminDiagBackendReadStepBadGatewayProxy:
    'Verifique o registo de erros do proxy inverso e confirme que o host e a porta upstream apontam para a implementação em execução. "Connection refused" significa que esse listener upstream não estava disponível.',
  adminDiagBackendReadStepBadGatewayRefresh:
    'Atualize os diagnósticos quando o upstream voltar a responder. HTTP 502 é uma resposta do proxy, não um tempo limite do pedido.',
  adminDiagBackendReadStepNotFoundUpgrade:
    'Atualize a imagem do servidor. O endpoint existe no servidor, por isso nenhuma definição do cliente o alcança.',
  adminDiagBackendReadStepNotFoundIdentity:
    'Entretanto, leia a secção Ambiente e configuração. O bloco de identidade da implementação indica qual é a versão em produção, que é a primeira coisa a confirmar face a isto.',
  adminDiagBackendReadStepUnreachableGateway:
    'Verifique se o gateway está em execução e acessível a partir deste navegador. Todas as outras secções que precisam de uma leitura do servidor estarão vazias pelo mesmo motivo.',
  adminDiagBackendReadStepUnreachableRows:
    'Não interprete as linhas vazias abaixo como respostas negativas. Mostram "não comunicado" precisamente para que esta falha não seja confundida com uma indisponibilidade dos próprios serviços.',
  adminDiagBackendReadStepOtherReread:
    'Volte a ler o painel. Uma leitura falhada isolada costuma ser transitória, e esta secção não tem medições próprias para repetir.',
  adminDiagBackendReadStepOtherLogs:
    'Se persistir, os registos do gateway relativos ao endpoint de estado são o próximo sítio a ver. O texto do erro não é mostrado aqui nem incluído no relatório, de propósito: é o campo onde um pedido falhado coloca um endereço.',
  adminDiagBackendReadBecauseNoPayload:
    'O endpoint de estado de administração não devolveu nenhum payload, e a falha foi reduzida a um de cinco códigos fechados.',
  adminDiagBackendReadBecauseNoErrorText:
    'A mensagem de erro nunca é guardada, impressa nem incluída no relatório copiável. Interpola o que quer que o pedido tenha lançado, que é o dado com mais cara de endereço que esta secção recebe.',
  adminDiagBackendStorageHeading: 'Armazenamento persistente',
  adminDiagBackendStorageDescription:
    'A base de dados do próprio servidor: uma consulta de prontidão feita pelo serviço de autenticação, mais o estado da ligação, a sonda de escrita, o esquema, o pool e os tempos de ida e volta comunicados pelo serviço que DETÉM o handle. Esses seis chegam juntos pela rota de runtime da autenticação e são condensados numa única linha identificada quando essa rota não respondeu, porque seis linhas a dizer "não comunicado" são lidas como seis falhas e são, na verdade, uma única entrada em falta; também nunca são preenchidos a partir das sondas, já que uma sonda que diz que um serviço responde nada diz sobre o estado da sua ligação, do seu esquema ou do seu pool. AUSENTE NÃO É ZERO em nenhum deles, e cada ausência tem a sua própria formulação: um esquema ilegível, um driver sem pool, uma sonda que não terminou. Nenhuma connection string, host, porta ou nome de base de dados é lido ou comunicado nesta secção. Uma contagem de linhas mortas da outbox NÃO é mostrada como linha vazia, de propósito: continua a não haver quem a produza, e uma contagem vazia convida a lê-la como zero.',
  adminDiagBackendValueAnswering: 'a responder',
  adminDiagBackendValueNotAnswering: 'sem resposta',
  adminDiagBackendAuthDbLabel: 'Ida e volta à base de dados de autenticação',
  adminDiagBackendAuthDbNote:
    'A verificação de prontidão do próprio serviço de autenticação, que é uma consulta real sobre a ligação que ele detém. Prova direta e restrita: estabelece que a base de dados responde e nada diz sobre o estado das migrações, a folga do pool ou a capacidade de escrita. É também o único sinal de base de dados que algum endpoint legível por este painel fornece — as bases de dados do servidor de sincronização, das revisões e dos ficheiros não têm equivalente aqui.',
  adminDiagBackendAuthReadinessLabel: 'Ida e volta da prontidão da autenticação',
  adminDiagBackendAuthReadinessNote:
    'Quanto tempo demorou a sonda de prontidão da autenticação no seu todo: um salto de rede interno, mais a consulta à base de dados, mais o ping à cache. É indicado como contexto e não como medição da base de dados, porque uma resposta lenta aqui não diz qual dos três foi lento. As durações são arredondadas a segundos inteiros, por isso "menos de 1 s" é a leitura saudável e qualquer valor em segundos já consome a maior parte do orçamento da sonda.',
  adminDiagBackendDatastoreSilentLabel: 'Ligação, esquema, pool e tempos de ida e volta',
  adminDiagBackendDatastoreSilentNote:
    'Seis campos, nomeados aqui em vez de mostrados como seis linhas vazias: o estado da ligação da origem de dados, o que uma instrução de escrita real estabeleceu, se o esquema em produção corresponde à versão, as ligações em uso face ao máximo do pool, e os tempos de ida e volta de leitura e de escrita. São comunicados pelo serviço que DETÉM a ligação e chegam a este painel pela rota de runtime da autenticação, por isso faltam todos ao mesmo tempo e por um único motivo — um servidor anterior a este bloco, ou um processo de autenticação que não pôde ser sondado, o que a linha de runtime da autenticação na secção Ambiente e configuração indica. NÃO são preenchidos a partir das sondas de prontidão acima, de propósito: uma sonda que diz que um serviço responde nada diz sobre o estado da sua ligação, do seu esquema ou do seu pool. Cada um aparece na sua própria linha assim que essa rota responder, e entretanto este bloco fica indeterminado, porque dois factos respondidos em oito não fazem uma base de dados saudável.',
  adminDiagBackendConnectionStateLabel: 'Estado da ligação à base de dados',
  adminDiagBackendConnectionStateNote:
    'Indica se o serviço persistente detém uma origem de dados LIGADA ou apenas um handle, segundo o serviço que a detém. Não é uma linha académica: este repositório já publicou um getter que reconstruía uma origem de dados não ligada a cada leitura, pelo que os consumidores ligados depois de criada a origem ligada recebiam um objeto morto e todos os comandos persistentes falhavam — em todas as topologias, com o contentor sempre a indicar que estava pronto. "handle-only" é exatamente esse estado e é o valor que nenhuma sonda de prontidão consegue ver. "other" é o SERVIDOR a condensar um token que a sua própria versão não sabia nomear, o que nada diz sobre o handle e não tem veredito; já "other (não reconhecido)" significa que este cliente está atrás do seu servidor.',
  adminDiagBackendWriteProbeLabel: 'Sonda de escrita na base de dados',
  adminDiagBackendWriteProbeNote:
    'O que uma instrução de escrita REAL estabeleceu, coisa que nenhuma leitura consegue. A sonda é uma autoatribuição sob um predicado impossível, por isso não corresponde a nenhuma linha, não bloqueia nenhuma linha e não escreve nenhum registo de undo — e um servidor só de leitura, uma réplica só de leitura e uma permissão UPDATE revogada recusam-na, enquanto todas as leituras neste ecrã, incluindo a consulta de prontidão da autenticação acima, continuam a passar. "accepted" é indicado como indeterminado de propósito: aceitar uma instrução que não altera nada é necessário para uma escrita funcionar, mas não o prova, porque um volume cheio, uma restrição ou um trigger recusam a escrita real. "refused" é conclusivo e mantém o veredito. "not-attempted" é uma implementação onde a sonda não foi executada, e não uma onde falhou.',
  adminDiagBackendWriteProbeObserved:
    'que uma instrução que não altera nenhuma linha foi aceite ou recusada pelo serviço que detém a ligação',
  adminDiagBackendWriteProbeCannotConfirm: 'que uma escrita real, com linhas para alterar, seria bem-sucedida',
  adminDiagBackendMigrationsLabel: 'Migrações do esquema',
  adminDiagBackendMigrationsNote:
    'Indica se o esquema em produção corresponde à versão. Um esquema com uma migração em atraso responde à prontidão, serve a maioria das rotas e falha exatamente as que usam as colunas novas, o que se apresenta como uma única funcionalidade avariada e não como um problema da base de dados. É comunicada uma contagem, e nenhum nome de esquema, tabela ou coluna. UMA CONTAGEM AUSENTE NÃO É ZERO: a tabela de migrações não pôde ser lida, por isso nada se sabe sobre o atraso do esquema — apresentá-lo como "nenhuma pendente" seria o painel a inventar a leitura mais tranquilizadora possível.',
  adminDiagBackendValueSchemaUnreadable: 'esquema ilegível',
  adminDiagBackendValueCountUnreported: '(contagem não comunicada)',
  adminDiagBackendValuePending: 'pendentes',
  adminDiagBackendPoolLabel: 'Pool de ligações em uso',
  adminDiagBackendPoolNote:
    'Ligações em uso face ao máximo do pool. O esgotamento apresenta-se como latência e não como erro — cada consulta espera por uma ligação livre e depois é bem-sucedida —, que é o sintoma que este painel tem mais dificuldade em atribuir só a partir de uma sonda de prontidão. Duas contagens, nunca uma connection string. SEM VALORES NÃO É UM POOL VAZIO: um driver sem pool não comunica nenhum dos dois, o que é a resposta completa e correta no SQLite que o contentor único incluído usa, e aí não há nada para esgotar.',
  adminDiagBackendPoolNoneEvidence:
    'O serviço comunicou o seu bloco de base de dados sem nenhum valor de pool, o que corresponde a um driver sem pool — SQLite. Não há nada para saturar, por isso não há nada para avaliar.',
  adminDiagBackendValueOf: 'de',
  adminDiagBackendReadRoundTripLabel: 'Ida e volta de leitura na base de dados',
  adminDiagBackendReadRoundTripNote:
    'Uma leitura medida pelo serviço que detém a ligação, sem salto de rede nem enquadramento HTTP — o valor que a duração da prontidão da autenticação acima substitui mal, porque essa inclui também um salto interno e um ping à cache. Ausente significa que essa sonda não terminou, o que não é uma ida e volta de zero.',
  adminDiagBackendWriteRoundTripLabel: 'Ida e volta de escrita na base de dados',
  adminDiagBackendWriteRoundTripNote:
    'Indicado separadamente da leitura de propósito: uma réplica só de leitura, um volume cheio e uma longa espera por bloqueio passam numa leitura e falham numa escrita. SE a escrita foi de todo aceite é a linha da sonda acima — esta indica apenas quanto tempo demorou — e ausente aqui significa que a tentativa não terminou, e não que foi instantânea.',
  adminDiagBackendAuthDbDownTitle: 'A base de dados do serviço de autenticação não está a responder',
  adminDiagBackendAuthDbDownDetail:
    'O início de sessão, a validação de sessões e todos os comandos do socket que revalidam a sessão falham enquanto isto se mantiver, porque todos leem a base de dados de autenticação. É o próprio serviço de base de dados que tem de ser reparado; nada neste ecrã é uma definição que mude o resultado.',
  adminDiagBackendAuthDbDownObserved:
    'que a verificação de prontidão do próprio serviço de autenticação indica que a sua base de dados não responde',
  adminDiagBackendAuthDbDownCannotConfirm: 'que operações já estão a falhar para os utilizadores',
  adminDiagBackendHandleTitle: 'Um serviço persistente detém uma origem de dados que nunca foi ligada',
  adminDiagBackendHandleDetail:
    'A instância ligada foi substituída por uma nova, não ligada, pelo que os consumidores ligados depois do arranque receberam um objeto morto. A prontidão passa e o processo parece saudável; todos os comandos persistentes sobre esse handle falham. É um defeito de código e nenhuma configuração o alcança.',
  adminDiagBackendWritesRefusedTitle: 'A base de dados recusou uma instrução que não altera nada',
  adminDiagBackendWritesRefusedDetail:
    'A sonda é uma autoatribuição sob um predicado impossível: não corresponde a nenhuma linha, não bloqueia nada e não escreve nenhum registo de undo, por isso um armazenamento que a recusa também recusa todas as escritas reais. Há três implementações que chegam aqui e todas passam em todas as leituras deste ecrã — um servidor aberto só de leitura, uma réplica só de leitura a receber escritas e um utilizador da base de dados com a permissão UPDATE revogada. O sintoma é que o início de sessão, a sincronização e a partilha leem tudo bem e nada pode ser guardado.',
  adminDiagBackendWritesRefusedObserved:
    'que o serviço que detém a ligação viu recusada uma instrução de escrita que afeta zero linhas',
  adminDiagBackendWritesRefusedCannotConfirm: 'qual das três causas se aplica nesta implementação',
  adminDiagBackendMigrationsPendingTitle: 'O esquema em produção está atrasado em relação à versão',
  adminDiagBackendMigrationsPendingDetail:
    'Um esquema parcialmente migrado é a falha que parece um erro de uma funcionalidade: a prontidão passa, a maioria das rotas funciona e as rotas que usam as colunas novas respondem 500. A contagem ao lado indica o atraso, que é a única parte de um esquema que este painel comunica.',
  adminDiagBackendAuthDbRemedySummary:
    'A verificação de prontidão do próprio serviço de autenticação indica que a sua base de dados não responde. O início de sessão, a validação de sessões e todos os comandos do socket que revalidam uma sessão falham enquanto isto se mantiver. A correção está no serviço de base de dados, não em nenhuma definição deste ecrã.',
  adminDiagBackendAuthDbRemedyStepRunning:
    'Verifique se o serviço de base de dados está em execução e a aceitar ligações. Na stack compose incluída é o serviço db; no contentor único é a base de dados incluída, gerida pelo supervisord.',
  adminDiagBackendAuthDbRemedyStepDisk:
    'Verifique se a base de dados tem espaço em disco. Um volume cheio aceita ligações e falha escritas, o que faz esta verificação passar de forma intermitente em vez de falhar de vez.',
  adminDiagBackendAuthDbRemedyStepSettings:
    'Não comece por alterar as definições da base de dados de autenticação. Esta verificação é uma ida e volta sobre a ligação que o serviço de autenticação JÁ criou no arranque, por isso a falha significa que o outro lado deixou de responder — e, de qualquer forma, uma definição alterada só seria lida após um reinício.',
  adminDiagBackendAuthDbRemedyStepReread:
    'Volte a ler este painel quando a base de dados responder. Nada aqui precisa de ser reiniciado para a verificação recuperar.',
  adminDiagBackendAuthDbRemedyBecauseCheck:
    'O endpoint de prontidão do serviço de autenticação executou a verificação da base de dados e indicou que falhou. É uma ida e volta real, feita pelo serviço que detém a ligação.',
  adminDiagBackendAuthDbRemedyBecauseNecessary:
    'Uma verificação da base de dados a falhar é condição necessária para o início de sessão falhar, e é por isso que a conclusão acima mantém o veredito em vez de o limitar.',
  adminDiagBackendAuthDbRemedyBecauseNoAddress:
    'Este painel não lê nem comunica nenhum endereço, porta ou nome de base de dados, por isso esta solução não consegue dizer QUAL base de dados — apenas que a que o serviço de autenticação detém não responde.',
  adminDiagBackendHandleRemedySummary:
    'Um serviço persistente indica que detém um handle de base de dados que nunca foi ligado. É um defeito de código, não uma definição: o handle é reconstruído a cada leitura, por isso o que estava ligado é descartado e os consumidores ligados depois do arranque recebem um objeto morto.',
  adminDiagBackendHandleRemedyStepUpgrade:
    'Atualize para uma versão cujo getter da origem de dados guarde em cache a instância que ligou. Nenhuma variável de ambiente alcança isto — o defeito está no acessor, e a configuração não muda o objeto que ele devolve.',
  adminDiagBackendHandleRemedyStepSymptom:
    'Enquanto isto se mantiver, conte com um sintoma total e silencioso: o processo arranca, a prontidão passa e todos os comandos persistentes falham numa ligação que nunca foi aberta.',
  adminDiagBackendHandleRemedyStepOthers:
    'Verifique os serviços que ainda têm a forma sem cache, e não apenas o que está a comunicar o problema. Os pacotes de revisões e de websockets têm o mesmo acessor, latente apenas enquanto nada ler o getter duas vezes.',
  adminDiagBackendHandleRemedyBecauseState:
    'O serviço indicou um handle no estado "handle-only": existe uma instância e nunca foi inicializada.',
  adminDiagBackendHandleRemedyBecauseHistory:
    'Este repositório já publicou exatamente este defeito uma vez, no servidor de sincronização, e partiu todos os comandos de sincronização persistentes em todas as topologias enquanto o contentor indicava que estava pronto.',
  adminDiagBackendWritesRemedySummary:
    'A base de dados aceitou uma leitura e recusou uma instrução que não altera nada, por isso vai recusar todas as escritas reais. A correção está na base de dados ou na permissão, não na configuração desta implementação.',
  adminDiagBackendWritesRemedyStepReadOnly:
    'Verifique se o servidor está aberto só de leitura, ou se o endereço dado a este serviço aponta para uma RÉPLICA DE LEITURA. Uma réplica responde perfeitamente a todas as leituras deste ecrã e recusa todo o DML, que é exatamente esta leitura.',
  adminDiagBackendWritesRemedyStepGrant:
    'Verifique a permissão UPDATE do utilizador da base de dados com que este serviço se liga. Uma permissão de escrita revogada produz o mesmo resultado com o servidor totalmente gravável.',
  adminDiagBackendWritesRemedyStepVolume:
    'Verifique se o volume do anfitrião da base de dados está cheio. Um armazenamento sem espaço recusa escritas enquanto continua a servir leituras do que já lá está.',
  adminDiagBackendWritesRemedyStepNoRestart:
    'Não reinicie esta aplicação para resolver o problema. A sonda é repetida a cada leitura deste painel, por isso a linha volta a responder assim que o armazenamento aceitar uma escrita.',
  adminDiagBackendWritesRemedyBecauseRefused:
    'O serviço que detém a ligação indicou que uma instrução de escrita que afeta zero linhas foi RECUSADA. Não corresponde a nenhuma linha, não bloqueia nada e não escreve nenhum registo de undo, por isso nada na própria instrução pode ser a causa.',
  adminDiagBackendWritesRemedyBecauseReads:
    'Todas as verificações baseadas em leituras neste ecrã — incluindo a consulta de prontidão da autenticação — passam neste estado, e é por isso que merece uma linha própria em vez de ser deduzido da latência.',
  adminDiagBackendMigrationsRemedySummaryUnknown:
    'O esquema em produção está atrasado em relação à versão. Execute as migrações e reinicie — sem reconstruir.',
  adminDiagBackendMigrationsRemedySummaryOne:
    'O esquema em produção tem uma migração em atraso em relação à versão. Execute-a e reinicie — sem reconstruir.',
  adminDiagBackendMigrationsRemedySummaryMany:
    'O esquema em produção está atrasado em relação à versão (migrações em atraso: {{pending}}). Execute-as e reinicie — sem reconstruir.',
  adminDiagBackendMigrationsRemedyStepRun:
    'Deixe o serviço executar as suas próprias migrações no arranque, ou execute-as explicitamente, conforme a forma como esta implementação está configurada para migrar.',
  adminDiagBackendMigrationsRemedyStepPartial:
    'Não interprete um esquema parcialmente migrado como saudável. Responde à prontidão, serve a maioria das rotas e falha exatamente as rotas que usam as colunas novas — o que se apresenta como uma funcionalidade avariada e não como um problema da base de dados.',
  adminDiagBackendMigrationsRemedyStepRestart: 'Reinicie o serviço depois de migrar e volte a ler este painel.',
  adminDiagBackendMigrationsRemedyBecauseApplied:
    'O serviço indicou que nem todas as migrações incluídas nesta versão foram aplicadas.',
  adminDiagBackendMigrationsRemedyBecauseCount:
    'É comunicada uma contagem e nenhum nome de esquema, tabela ou coluna: o facto relevante para o diagnóstico é o tamanho do atraso, e os nomes são um facto sobre os seus dados.',
  adminDiagBackendCacheHeading: 'Cache partilhada',
  adminDiagBackendCacheDescription:
    'Os dois clientes de cache que esta implementação detém, apresentados como os factos independentes que são. Ambas as linhas são uma ida e volta real e não uma leitura de configuração — se uma variável de ligação está definida, e se esta topologia sequer a lê, pertence a Ambiente e configuração e não se repete aqui.',
  adminDiagBackendValueNoClientBound: 'nenhum cliente associado',
  adminDiagBackendGatewayCacheLabel: 'Ping à cache do gateway',
  adminDiagBackendGatewayCacheNote:
    'Um ping real ao cliente que este gateway detém, feito de novo a cada leitura do estado. Quatro estados e não dois: "nenhum cliente associado" é um facto comunicado e é CORRETO no contentor único, onde o estado partilhado em tempo real vive no único processo que detém os sockets — por isso é informativo e não uma falha. A falha é um cliente que existe e não responde.',
  adminDiagBackendAuthCacheLabel: 'Ping à cache da autenticação',
  adminDiagBackendAuthCacheNote:
    'Um cliente DIFERENTE, noutro processo, do da linha acima. Os dois falham de forma independente e têm correções diferentes, e é por isso que são duas linhas: o serviço de autenticação usa a sua cache para o estado das sessões e dos limites de pedidos, e o gateway usa a sua para os bilhetes, as concessões e os orçamentos de sockets em tempo real.',
  adminDiagBackendCacheNeededLabel: 'Cache partilhada necessária aqui',
  adminDiagBackendCacheNeededNote:
    'Deduzida da forma de implementação comunicada; é a linha que decide se "nenhum cliente associado" acima é um problema ou a configuração pretendida. Não tem veredito próprio. As DEFINIÇÕES por trás dela — CACHE_TYPE, as variáveis de ligação e se esta topologia sequer as lê — cabem à secção Ambiente e configuração e não se repetem aqui.',
  adminDiagBackendCacheDownTitle: 'O gateway detém um cliente de cache que não está a responder',
  adminDiagBackendCacheDownDetail:
    'Um cliente associado no arranque que agora falha o ping é uma falha do outro lado. Numa topologia que precisa de estado partilhado, isto fecha o canal em tempo real: não é possível emitir bilhetes, obter concessões de comandos nem ler o orçamento de sockets por utilizador.',
  adminDiagBackendCacheDownObserved: 'que o cliente de cache que este gateway detém não respondeu ao ping',
  adminDiagBackendCacheDownCannotConfirm: 'que o canal em tempo real está a falhar por causa disso',
  adminDiagBackendCacheAbsentTitle:
    'Esta forma de implementação precisa de estado de cache partilhado e não tem nenhum',
  adminDiagBackendCacheAbsentDetail:
    'A forma comunicada é a stack compose incluída, onde mais de um processo tem de estar de acordo sobre bilhetes, concessões de comandos e orçamentos de sockets. Um único processo não consegue guardar esse estado por uma frota inteira, por isso o canal em tempo real não pode funcionar aqui até haver um cliente de cache associado.',
  adminDiagBackendCacheDownRemedySummary:
    'Este gateway tem um cliente Redis e o ping não respondeu. É o serviço de cache que tem de ser reparado; nenhuma variável desta implementação muda o resultado enquanto ele estiver em baixo.',
  adminDiagBackendCacheDownRemedyStepRunning:
    'Verifique se o serviço de cache está em execução e acessível a partir do gateway. Um cliente associado no arranque que agora excede o tempo limite é uma falha do outro lado, não de configuração.',
  adminDiagBackendCacheDownRemedyStepRequired:
    'Nesta topologia, trate isto como essencial: o canal em tempo real guarda os bilhetes, as concessões de comandos e o orçamento de sockets por utilizador em estado partilhado, por isso, enquanto a cache estiver em baixo, os novos sockets são recusados e o canal não pode ser restabelecido.',
  adminDiagBackendCacheDownRemedyStepNotRequired:
    'Leia a linha de requisito ao lado desta antes de agir. Se esta topologia não precisar de estado partilhado, uma cache configurada mesmo assim merece ser reparada ou removida, mas não é ela que está a avariar o canal.',
  adminDiagBackendCacheDownRemedyStepNoMemory:
    'Não mude CACHE_TYPE para memory só para pôr esta linha a verde. Isso silencia o sintoma e remove o estado partilhado de que uma implementação com vários processos precisa; as linhas de configuração respetivas estão na secção Ambiente e configuração.',
  adminDiagBackendCacheDownRemedyStepReread:
    'Volte a ler este painel quando a cache responder. O ping é feito de novo a cada leitura do estado.',
  adminDiagBackendCacheDownRemedyBecausePing:
    'O gateway indicou que detém um cliente Redis e que o ping não foi bem-sucedido dentro do tempo limite do endpoint de estado.',
  adminDiagBackendCacheDownRemedyBecauseRequired:
    'A forma de implementação comunicada é a stack compose incluída, onde o estado de cache partilhado é obrigatório e não opcional.',
  adminDiagBackendCacheDownRemedyBecauseUnknown:
    'A forma de implementação não foi comunicada, por isso não foi possível determinar se esta cache é necessária aqui — a conclusão acima limita a sua afirmação em conformidade.',
  adminDiagBackendCacheAbsentRemedySummary:
    'Esta forma de implementação precisa de estado de cache partilhado e este gateway não tem nenhum cliente Redis. Configure um e reinicie — sem reconstruir.',
  adminDiagBackendCacheAbsentRemedyStepRows:
    'Abra a secção Ambiente e configuração e leia as linhas CACHE_TYPE e REDIS_URL. São as duas definições que decidem se há um cliente associado, e é nessa secção que a sua presença e relevância são indicadas; esta apenas indica que o cliente falta.',
  adminDiagBackendCacheAbsentRemedyStepConfigure:
    'Defina o tipo de cache e a ligação ao serviço de cache e reinicie o gateway. A associação é feita uma única vez, quando o contentor é configurado — um valor que chegue depois não é lido.',
  adminDiagBackendCacheAbsentRemedyStepLane:
    'Não conte com o canal em tempo real a funcionar entretanto. Os bilhetes, as concessões de comandos e o orçamento de sockets por utilizador são o estado partilhado que este cliente guarda, e um único processo não os consegue guardar por uma frota inteira.',
  adminDiagBackendCacheAbsentRemedyBecauseNoClient:
    'O gateway indicou que não tem cliente Redis, e a forma de implementação comunicada é a stack compose incluída e não o contentor único.',
  adminDiagBackendCacheAbsentRemedyBecauseSingle:
    'No contentor único isto seria correto e esperado — o único processo que detém os sockets também detém esse estado —, e é por isso que esta conclusão só é levantada numa forma que precisa dele.',
  adminDiagBackendCommsHeading: 'Comunicação entre serviços internos',
  adminDiagBackendCommsDescription:
    'Indica se este gateway chega aos outros serviços, com que latência e com que tipo de falha. Cada linha indica o que foi MEDIDO — o resultado de uma sonda de prontidão — e não um veredito sobre o serviço, porque a sonda resolve o seu próprio endereço base e esse endereço pode ser diferente do que as chamadas reais usam; as conclusões fazem essa inferência à parte e limitam-na. O TRANSPORTE que o gateway usa para chegar à autenticação e ao servidor de sincronização, e os respetivos contadores por chamada, cabem a Ambiente e configuração e não se repetem aqui. Nada neste módulo lê o detalhe de falha por serviço: é texto livre do servidor e é exatamente onde uma falha de sonda coloca o endereço que não conseguiu alcançar.',
  adminDiagBackendServiceLabelApiGateway: 'Este gateway, autodeclarado',
  adminDiagBackendServiceLabelAuth: 'Sonda do serviço de autenticação',
  adminDiagBackendServiceLabelSyncingServer: 'Sonda do servidor de sincronização',
  adminDiagBackendServiceLabelFiles: 'Sonda do serviço de ficheiros',
  adminDiagBackendServiceLabelRevisions: 'Sonda do serviço de revisões',
  adminDiagBackendServiceLabelWebsocketGateway: 'Sonda do gateway de WebSocket',
  adminDiagBackendValueAnsweringNotReady: 'a responder, não está pronto',
  adminDiagBackendValueAnsweringRefusing: 'a responder, a recusar',
  adminDiagBackendValueDidNotConnect: 'não ligou',
  adminDiagBackendValueNotConfigured: 'não configurado',
  adminDiagBackendServiceNoteApiGateway:
    'Não é uma sonda. O processo que respondeu a este pedido acrescenta-se à lista como acessível, incondicionalmente, por isso esta linha é uma constante e é indicada como indeterminada em vez de verde. Mantém-se porque a sua ausência seria significativa: um payload sem a entrada própria não é um payload que esta versão compreenda.',
  adminDiagBackendServiceNoteAuth:
    'A única sonda com uma verificação de dependências por trás: a rota de prontidão da autenticação faz uma consulta à base de dados e um ping à cache antes de responder, por isso esta linha a falhar e as linhas de armazenamento a falhar são o mesmo evento visto duas vezes. Todos os pedidos autenticados nesta implementação passam por este serviço.',
  adminDiagBackendServiceNoteSyncingServer:
    'O backend persistente das notas. Esta sonda a falhar é a causa de comunicação interna mais clara para a sincronização de notas passar para HTTP — mas não o prova: a sonda resolve o seu próprio endereço base, que pode ser diferente daquele em que este gateway faz as chamadas reais.',
  adminDiagBackendServiceNoteFiles:
    'Apenas o canal de ficheiros. Com esta sonda a falhar, as notas continuam a sincronizar normalmente enquanto os carregamentos e as transferências falham, e é por isso que tem uma linha própria em vez de fazer parte de um veredito único do backend.',
  adminDiagBackendServiceNoteRevisions:
    'Histórico de notas. Uma falha aqui é invisível até alguém abrir uma lista de revisões, por isso é a sonda com mais probabilidade de ficar a vermelho durante dias sem queixas.',
  adminDiagBackendServiceNoteWebsocketGateway:
    'Espera-se "não configurado" no contentor único, onde o gateway é composto no próprio processo e não há um serviço separado para sondar. Não defina um endereço de sonda para pôr esta linha a verde: transformaria um "não configurado" correto num "inacessível" incorreto e não mudaria nada no canal em tempo real.',
  adminDiagBackendFilesTargetConfigured:
    'FILES_SERVER_PROBE_URL está definido, por isso a sonda contactou o endereço interno que esta implementação configurou para o serviço de ficheiros.',
  adminDiagBackendFilesTargetColocated:
    'FILES_SERVER_PROBE_URL não está definido, por isso a sonda recorreu ao loopback na porta dos ficheiros — e, em todas as topologias que este repositório publica, isso É o processo de ficheiros: tanto a stack compose incluída como o contentor único o executam ao lado do gateway, pelo que não foi preciso configurar nenhum endereço. A única configuração que o contornaria é um serviço de ficheiros a correr num contentor próprio sem esta variável definida, e isso não se distingue daqui; defina FILES_SERVER_PROBE_URL se for essa a sua implementação. Seja como for, a questão em aberto não é o endereço — é a credencial.',
  adminDiagBackendFilesTargetUnknown:
    'Não foi possível determinar se foi configurado um endereço de sonda: esta implementação não comunicou nenhuma entrada de presença para FILES_SERVER_PROBE_URL. Nas topologias publicadas, o recurso alternativo chega na mesma ao processo de ficheiros, por isso nada se afirma num sentido ou noutro.',
  adminDiagBackendInProcessEvidence:
    'Num contentor único, o gateway chama este serviço no próprio processo, por isso a sua rota de prontidão não tem listener para a sonda contactar. Uma sonda que não ligou nada diz, portanto, sobre o serviço. É a verificação que o exercita — uma sincronização, uma leitura de revisão, uma ida e volta de ficheiro — que informa sobre ele.',
  adminDiagBackendSelfReportObserved: 'que o gateway que respondeu a este pedido se listou a si próprio como acessível',
  adminDiagBackendSelfReportCannotConfirm: 'que este gateway está saudável em qualquer aspeto que não testou',
  adminDiagBackendProbeObserved:
    'que {{service}} respondeu a uma rota de prontidão não autenticada no endereço em que este gateway o sonda',
  adminDiagBackendProbeCannotConfirm:
    'que um pedido AUTORIZADO a este serviço é bem-sucedido — a sonda não é autenticada, por isso uma credencial que o outro lado recuse é-lhe invisível, e nenhuma sonda conclui uma leitura parcial',
  adminDiagBackendCallPathObserved: 'que a sonda de prontidão que este gateway fez a esse serviço não respondeu',
  adminDiagBackendCallPathCannotConfirm:
    'que o endereço em que este gateway faz as chamadas da aplicação também está a falhar',
  adminDiagBackendSlowestLabel: 'Sonda interna mais lenta',
  adminDiagBackendSlowestNote:
    'A resposta mais lenta de qualquer serviço sondado, com a parte do tempo permitido que usou. A fração é a metade útil: uma sonda a quatro quintos do prazo não falhou, mas está a uma resposta lenta de ser indicada como inacessível — que é o que um operador vê como um serviço "intermitente". O prazo é uma constante desta versão, por isso nenhuma configuração é lida para o obter.',
  adminDiagBackendValueOfDeadline: 'do prazo',
  adminDiagBackendNearestLabel: 'Serviço mais perto do prazo',
  adminDiagBackendNearestNote:
    'A que sonda pertence a duração ao lado. Nomeado a partir da lista fechada de serviços desta versão; um nome comunicado por um gateway mais recente é contado na linha abaixo e nunca é mostrado.',
  adminDiagBackendReportedLabel: 'Serviços comunicados',
  adminDiagBackendReportedNote:
    'Quantas entradas o payload trazia. Uma contagem em vez de uma lista, porque as linhas acima são construídas a partir dos nomes fechados desta versão: um serviço comunicado por um gateway mais recente é contado aqui e nunca se torna o rótulo de uma linha.',
  adminDiagBackendUnrecognisedLabel: 'Serviços não reconhecidos comunicados',
  adminDiagBackendUnrecognisedNote:
    'Entradas cujo nome não tem linha nesta versão. Não são descartadas em silêncio — um serviço desconhecido mas comunicado continua a ser uma prova — nem são nomeadas, porque um nome vindo da rede é o único campo deste payload que pode vir a conter um endereço.',
  adminDiagBackendFileTransferTitle: 'A transferência de ficheiros não foi testada',
  adminDiagBackendFileTransferDetail:
    'A sonda de ficheiros vale alguma coisa: a sua rota de prontidão só responde 200 quando a verificação de armazenamento do serviço de ficheiros passou e, onde o Redis está configurado para ele, o Redis respondeu — por isso uma sonda verde exclui que o processo esteja em baixo e que o armazenamento ou o Redis estejam inacessíveis. O que nenhuma linha aqui faz é exercitar o caminho autorizado que uma transferência real percorre: emitir um token valet na autenticação, apresentá-lo ao serviço de ficheiros, fazer com que este o aceite e concluir uma leitura parcial. Uma credencial que o outro lado recuse é invisível para uma sonda não autenticada, e o mesmo acontece com um pedido parcial que fique parado. Uma nota sobre topologia, para não o mandar atrás de um mecanismo que não se aplica: dois serviços com valores de VALET_TOKEN_SECRET ou AUTH_JWT_SECRET não vazios mas DIFERENTES satisfariam todas as linhas aqui e recusariam todas as transferências — mas nas imagens que este repositório publica isso não pode acontecer, porque o entrypoint exporta ambas as chaves uma vez, sem prefixo, antes de o supervisord arrancar, sem ambiente por programa, e a autenticação e os ficheiros leem essa mesma chave desse mesmo ambiente de processo. Só é uma hipótese real onde os serviços são configurados separadamente. Leia as linhas de ficheiros como "nada visível está mal configurado", nunca como "as transferências de ficheiros funcionam": se os anexos estão a falhar, este ecrã não validou o canal de ficheiros, e o campo que o faria é indicado no cabeçalho desta secção.',
  adminDiagBackendProbeDepthTitle:
    'Não é possível determinar a profundidade destas sondas numa versão não identificada',
  adminDiagBackendProbeDepthDetail:
    'Cada sonda pergunta primeiro a uma rota de prontidão e recorre a uma simples rota de atividade quando essa responde 404 — e indica o resultado superficial como "ok", com a distinção num campo de texto livre que este painel não lê porque pode conter um endereço. Numa imagem atual, esse recurso não pode ser usado para o serviço de ficheiros: a sua rota de prontidão não tem middleware e só responde 200 ou 503. Mas esta versão não registou nenhuma revisão, por isso nada aqui estabelece que a imagem em execução é atual, e as duas incógnitas somam-se: uma profundidade de sonda inverificável numa versão não identificável. Marque a versão (SRN_DEPLOY_REVISION na criação da imagem) e isto resolve-se sozinho — a secção Ambiente e configuração tem essa linha. Até lá, leia cada "a responder" neste ecrã como "respondeu alguma coisa" e veja no cabeçalho desta secção o único campo que indicaria diretamente a profundidade da sonda.',
  adminDiagBackendProbeDepthObserved:
    'que esta versão não registou nenhuma revisão e que a sonda não indica a profundidade',
  adminDiagBackendProbeDepthCannotConfirm: 'se uma dada sonda verificou a prontidão ou apenas a atividade',
  adminDiagBackendProbeFailedTitleOne: 'Uma sonda de prontidão interna está a falhar',
  adminDiagBackendProbeFailedTitleMany: 'Várias sondas de prontidão internas estão a falhar',
  adminDiagBackendProbeFailedDetail:
    'As linhas acima indicam quais e de que forma. NÃO se afirma que as chamadas da aplicação deste gateway a esses serviços também estejam a falhar: a sonda resolve o seu próprio endereço base, que pode ser diferente do que as chamadas reais usam, por isso a sonda acompanha o caminho das chamadas sem ser exigida por ele.',
  adminDiagBackendWsNotProbedTitle: 'Nenhum gateway de WebSocket é sondado nesta implementação',
  adminDiagBackendWsNotProbedDetail:
    'Apresentado como conclusão em vez de ficar numa linha discreta, porque a ação óbvia a tomar é a errada. No contentor único, o gateway é composto no próprio processo e não há nada para sondar, por isso esta é a leitura esperada e definir um endereço de sonda pioraria a linha, em vez de a melhorar.',
  adminDiagBackendNearDeadlineTitle: 'Uma sonda interna está perto do prazo',
  adminDiagBackendNearDeadlineDetail:
    'Nada falhou. É o estado que antecede um serviço a parecer alternar entre a responder e inacessível, e é o único aviso disponível antes do primeiro tempo limite — uma sonda ou está dentro do prazo ou é uma falha, sem meio-termo.',
  adminDiagBackendFileTransferRemedySummary:
    'Execute "Ida e volta da transferência de ficheiros". Nada aqui está mal configurado, tanto quanto este ecrã consegue ver, e nada aqui estabelece que uma transferência funciona: um carregamento real com leitura de volta resolve a questão.',
  adminDiagBackendFileTransferRemedyStepRun:
    'Prima Executar todas as verificações, ou execute "Ida e volta da transferência de ficheiros" no separador Verificações. Carrega um objeto descartável de bytes aleatórios, lê-o de volta, compara-o e elimina-o; não cria nenhum ficheiro na sua conta nem toca em nenhum dos seus. Anexar um ficheiro pequeno a uma nota e voltar a abri-lo estabelece o mesmo manualmente. Isso exercita todo o caminho autorizado — um token valet emitido na autenticação, apresentado ao serviço de ficheiros, aceite, e uma leitura parcial concluída —, que é a parte em que nenhuma sonda deste ecrã toca.',
  adminDiagBackendFileTransferRemedyStepRows:
    'Se isso falhar, leia as linhas de ficheiros acima como "o processo está ativo e o armazenamento respondeu" e nada mais. Uma credencial que o outro lado recuse e um pedido parcial parado são ambos invisíveis para uma sonda de prontidão não autenticada.',
  adminDiagBackendFileTransferRemedyStepSecrets:
    'Verifique se VALET_TOKEN_SECRET e AUTH_JWT_SECRET coincidem entre a autenticação e o serviço de ficheiros apenas onde esses serviços são configurados SEPARADAMENTE. Nas imagens que este repositório publica, o entrypoint exporta ambas as chaves uma vez, sem prefixo, antes de o supervisord arrancar, por isso não pode surgir aí nenhuma divergência e procurá-la é um beco sem saída.',
  adminDiagBackendFileTransferRemedyBecauseProbe:
    'A rota de prontidão dos ficheiros respondeu, o que exclui que o processo esteja em baixo e que o armazenamento ou o Redis estejam inacessíveis — e nada estabelece sobre uma transferência autorizada.',
  adminDiagBackendFileTransferRemedyBecauseAlways:
    'Esta conclusão é levantada sempre que a sonda de ficheiros é comunicada, incluindo quando a leitura é perfeita. É a falta de um teste mais forte, não um sintoma.',
  adminDiagBackendProbeDepthRemedySummary:
    'Marque a imagem com a sua revisão e isto resolve-se sozinho. Não pode ser corrigido no contentor em execução: a identidade só é publicada quando o marcador incorporado e o valor em runtime coincidem, por isso definir a variável agora não muda nada.',
  adminDiagBackendProbeDepthRemedyStepRebuild:
    'Reconstrua E reinicie com a revisão no ambiente de todo o comando: SRN_DEPLOY_REVISION=$(git rev-parse HEAD) docker compose up -d --build. A secção Ambiente e configuração tem a mesma instrução junto à linha de identidade a que pertence, e esta conclusão desaparece com ela.',
  adminDiagBackendProbeDepthRemedyStepRead:
    'Até lá, leia cada "a responder" neste ecrã como "respondeu alguma coisa". Um serviço cuja rota de prontidão responde 404 é sondado de novo quanto à atividade e continua a indicar ok, com a distinção num campo de texto livre que este painel se recusa a ler porque pode conter um endereço.',
  adminDiagBackendProbeDepthRemedyStepNotFault:
    'Não trate isto como uma falha de serviço. Nada é indicado como em baixo por causa disto: é o painel a dizer que não consegue determinar a profundidade das suas próprias sondas.',
  adminDiagBackendProbeDepthRemedyBecauseRevision:
    'Esta versão não registou nenhuma revisão, por isso nada aqui estabelece que a imagem em execução é recente o suficiente para o caminho de sonda superficial ser impossível.',
  adminDiagBackendProbeDepthRemedyBecauseCompound:
    'As duas incógnitas somam-se: uma profundidade de sonda inverificável numa versão não identificável. Cada uma isoladamente seria comunicável; juntas, não são.',
  adminDiagBackendProbeFailedRemedySummaryOne:
    'Uma sonda de prontidão que este gateway faz está a falhar: {{services}}. São os serviços sondados que têm de ser reparados; nada neste ecrã é uma definição que mude o resultado.',
  adminDiagBackendProbeFailedRemedySummaryMany:
    'Sondas de prontidão deste gateway a falhar ({{failed}}): {{services}}. São os serviços sondados que têm de ser reparados; nada neste ecrã é uma definição que mude o resultado.',
  adminDiagBackendProbeFailedRemedyStepUnreachable:
    'Verifique se cada serviço indicado está em execução. Uma sonda que não liga é um serviço parado ou um caminho de rede que não existe, e ambos estão do outro lado.',
  adminDiagBackendProbeFailedRemedyStepAlive:
    'Verifique os registos de cada serviço indicado. Responderam à sonda, por isso os processos estão vivos e algo de que dependem não está — na maioria das vezes, a sua própria base de dados ou cache.',
  adminDiagBackendProbeFailedRemedyStepLatency:
    'Leia a linha de latência ao lado. Uma sonda que falhou devagar estava à espera do prazo; uma que falhou de imediato foi recusada logo à partida, o que é outro lado diferente e outra correção.',
  adminDiagBackendProbeFailedRemedyStepNotProof:
    'Não trate uma sonda falhada como prova de que as chamadas da aplicação estão a falhar. A sonda resolve o seu próprio endereço base, que pode ser diferente daquele em que este gateway faz as chamadas reais — é exatamente por isso que a conclusão acima é indicada como indeterminada em vez de afirmar uma indisponibilidade.',
  adminDiagBackendProbeFailedRemedyStepReread:
    'Volte a ler este painel depois de reparar o serviço. Cada sonda é feita de novo a cada leitura do estado; nada fica em cache e nada aqui precisa de reinício.',
  adminDiagBackendProbeFailedRemedyBecauseUnreachable:
    'Pelo menos uma sonda indicou o serviço como inacessível: a própria ligação não se concluiu.',
  adminDiagBackendProbeFailedRemedyBecauseReachable:
    'Todas as sondas a falhar indicaram o serviço como acessível: respondeu, e a resposta não foi de prontidão.',
  adminDiagBackendProbeFailedRemedyBecauseNoAddress:
    'Este painel nunca indica que endereço foi sondado. Os serviços são nomeados a partir da lista fechada desta versão, e nenhum endereço, porta ou caminho é lido do payload.',
  adminDiagBackendWsNotProbedRemedySummary:
    'Nenhum gateway de WebSocket é sondado nesta implementação, e no contentor único isso está correto: o gateway é composto no próprio processo, por isso não há um serviço separado para sondar. Não defina WEB_SOCKET_SERVER_URL para pôr esta linha a verde.',
  adminDiagBackendWsNotProbedRemedyBecauseUnset:
    'A sonda indicou este serviço como não configurado, que é o único caso em que nunca houve um endereço para contactar.',
  adminDiagBackendWsNotProbedRemedyBecauseWorse:
    'Definir um endereço de sonda para um serviço que não está em execução transformaria um "não configurado" correto num "inacessível" incorreto, e não mudaria nada quanto ao funcionamento do canal em tempo real.',
  adminDiagBackendWsNotProbedRemedyBecauseSection:
    'O que o canal em tempo real está realmente a fazer cabe à secção WebSocket indicar, e não depende desta linha.',
  adminDiagBackendNearDeadlineRemedySummary:
    'Uma sonda de prontidão interna usou a maior parte do tempo permitido. Não falhou, mas com esta latência está a uma resposta lenta de ser indicada como inacessível.',
  adminDiagBackendNearDeadlineRemedyStepService:
    'Olhe para o serviço indicado na linha acima e não para este gateway. A sonda é um único pedido de prontidão; uma resposta lenta é o outro lado a ser lento.',
  adminDiagBackendNearDeadlineRemedyStepDeps:
    'Verifique primeiro a base de dados e a cache de que esse serviço depende. O esgotamento do pool e as esperas por bloqueios apresentam-se como latência, que é o sintoma que este painel tem mais dificuldade em atribuir sozinho.',
  adminDiagBackendNearDeadlineRemedyStepFlap:
    'Enquanto isto se mantiver, conte com a linha ao lado a alternar entre "a responder" e "inacessível". Essa alternância é esta latência, não duas falhas diferentes.',
  adminDiagBackendNearDeadlineRemedyBecauseFraction:
    'A sonda comunicada mais lenta usou pelo menos três quartos do prazo que este gateway lhe dá.',
  adminDiagBackendNearDeadlineRemedyBecauseConstant:
    'O prazo é uma constante desta versão, copiada dos tempos limite das sondas do próprio gateway, por isso a fração é obtida sem ler nenhuma configuração.',
  adminDiagBackendQueueHeading: 'Entrega de eventos e filas',
  adminDiagBackendQueueDescription:
    'Para que fila apontam as duas metades desta implementação. Se o ciclo do consumidor está de facto a funcionar, se há uma ponte de notificações ligada e quantas notificações foram despachadas cabe à secção WebSocket indicar, e não se repete aqui. Nada neste bloco lê ou comunica um endereço de fila, um endpoint ou uma credencial: um ESTADO de separação responde à pergunta do diagnóstico, e um endereço não responderia a nada do que este bloco pergunta.',
  adminDiagBackendFanOutLabel: 'Distribuição de eventos',
  adminDiagBackendFanOutNote:
    'Como os eventos de domínio e as notificações em tempo real saem deste processo: por uma fila ou no próprio processo. Deduzido de haver ou não uma fila configurada, o que é um booleano de presença — nenhum endereço de fila é lido, nem poderia ser. Ambos os modos são configurações corretas, por isso esta linha não tem veredito; é o contexto para ler a linha de separação abaixo.',
  adminDiagBackendTopicLabel: 'Tópico de eventos configurado',
  adminDiagBackendTopicNote:
    'Indica se está configurado um tópico de publicação a par da fila. Apenas presença. Ausente é uma configuração suportada numa implementação de nó único, que distribui os eventos no próprio processo, por isso nunca é uma falha por si só.',
  adminDiagBackendPrefixLabel: 'Prefixo da fila de eventos do gateway',
  adminDiagBackendPrefixNoteUnknown:
    'Indica se este gateway tem uma fila PRÓPRIA, deduzido de dois booleanos de presença: o `API_GATEWAY_SQS_QUEUE_URL` com prefixo e o `SQS_QUEUE_URL` sem prefixo. Não é dedutível aqui — o nome com prefixo não foi comunicado, ou está ausente enquanto o nome sem prefixo também não foi comunicado, e esse par é compatível tanto com uma fila herdada como com nenhuma fila. Nenhum endereço é lido em caso algum. Esta linha não tem veredito: indica uma configuração, e a linha de separação abaixo é onde está a pergunta a que responde em parte.',
  adminDiagBackendPrefixNoteOwn:
    'Este gateway tem uma fila própria: a variável com prefixo está definida, e o contentor escreve o dotenv do gateway a partir desse prefixo. É a correção do defeito medido abaixo a estar EM VIGOR. Não prova a separação — a presença não consegue comparar dois endereços, e nada aqui lê nenhum —, mas a sua ausência é a forma como o defeito acontece.',
  adminDiagBackendPrefixNoteNotOwn:
    'Há uma fila configurada e este gateway não tem nenhuma própria, por isso está a ler aquela para que o nome sem prefixo aponte. CORRETO numa implementação sem outro consumidor, e exatamente a configuração do defeito medido numa implementação com workers: uma fila entrega cada mensagem uma vez, por isso dois consumidores dividem o tráfego em vez de cada um o ver. Qual dos casos é este não se deduz da presença, e a linha abaixo di-lo em vez de adivinhar.',
  adminDiagBackendPrefixNoteNone:
    'Nenhum dos nomes está definido, por isso não há fila para as metades desta implementação partilharem. Os eventos são distribuídos no próprio processo, o que é uma configuração suportada e a predefinição de nó único.',
  adminDiagBackendPrefixNotePresenceOnly:
    'Apenas presença — nenhum endereço de fila, endpoint ou credencial é lido, nem poderia ser. Esta linha não tem veredito próprio, porque os mesmos dois booleanos são produzidos por uma implementação em que isto é correto e por outra em que é a falha.',
  adminDiagBackendConsumersLabel: 'Consumidores de fila no mesmo grupo',
  adminDiagBackendConsumersNote:
    'Quantos consumidores de fila existem NESTE grupo de processos: o gateway, quando tem uma fila configurada, mais um por cada worker do supervisord ao seu lado. Uma cardinalidade, nunca um endereço, e PROVA DE APOIO e não um veredito — e é por isso que não tem tom, seja qual for a leitura. UM NÃO SIGNIFICA "SEM COLISÃO": significa "o único consumidor que consigo ver", que é exatamente o que comunica uma implementação cujos workers correm noutro contentor. AUSENTE TAMBÉM NÃO SIGNIFICA ZERO OU UM: nada significa que o canal de controlo não respondeu, por isso não foi feito nenhum recenseamento. O veredito que isto alimenta é a linha abaixo, que o servidor deduz desta contagem e do par de presença da fila em conjunto, uma única vez, para que os dois não possam discordar.',
  adminDiagBackendConsumersNothingEvidence:
    'O servidor indicou que esta implementação distribui os eventos no próprio processo, sem fila configurada. Não há consumidores de fila para contar.',
  adminDiagBackendSeparationLabel: 'Separação de filas',
  adminDiagBackendValueUnclassifiable: 'não classificável a partir daqui',
  adminDiagBackendSeparationNote:
    'Indica se as metades desta implementação consomem filas SEPARADAS ou uma partilhada — o facto mais valioso deste bloco, e um defeito medido deste repositório e não uma hipótese: os workers chegaram a herdar o endereço da fila do gateway, ambas as metades consumiam de uma única fila, e cerca de quatro em cada cinco notificações em tempo real, mais os eventos de revisões e de e-mail, iam para o consumidor que ganhasse a corrida e eram depois eliminados, sem nada registado, porque ambos os consumidores eram bem-sucedidos em mensagens diferentes. O veredito é deduzido UMA vez, no servidor, a partir do par de presença da fila e do recenseamento de consumidores acima, para que esta linha e essa contagem não possam divergir.',
  adminDiagBackendSeparationNoteOld: 'Nada foi comunicado aqui: um servidor anterior a este bloco.',
  adminDiagBackendSeparationNoteWithheld:
    'O SERVIDOR VERIFICOU E RETEVE O VEREDITO, o que é uma resposta diferente de não verificar e é a única forma que este facto tem de o dizer. Acontece numa implementação que lê uma fila sem prefixo sem um segundo consumidor no mesmo grupo para comparar, ou onde não foi possível fazer recenseamento algum — e pode ainda existir um segundo consumidor noutro contentor, que este processo não consegue ver. Por isso, nenhum veredito, em vez do tranquilizador.',
  adminDiagBackendSeparationNoteVerdicts:
    'Só "inherited-shared-queue" tem veredito aqui, e é o comprovado: uma fila sem prefixo com um segundo consumidor no mesmo grupo a esvaziá-la. "none" fica sem veredito de propósito — o servidor chega a ele apenas a partir do MODO da implementação, e uma implementação compose sem workers distribui os eventos no próprio processo perfeitamente, por isso um tom aí seria um juízo sobre que serviços estão em execução feito a partir de um campo que não o diz. "in-process-fan-out" é o contentor único, onde a distribuição é uma chamada de função e está correta, não em falta.',
  adminDiagBackendQueueSharedTitle: 'Dois consumidores estão a ler a mesma fila de eventos',
  adminDiagBackendQueueSharedDetail:
    'Cada mensagem é entregue ao consumidor que a apanhar primeiro e depois eliminada, por isso a outra metade da implementação nunca a vê. O sintoma visível é intermitente: a maioria das notificações em tempo real não chega, os eventos de revisões e de e-mail desaparecem, e cada componente parece saudável porque está a processar as mensagens que ganhou.',
  adminDiagBackendQueueSharedRemedySummary:
    'Dê ao gateway no próprio processo uma fila própria em vez da que os workers consomem. Na stack compose incluída é o prefixo API_GATEWAY_SQS_*, que o entrypoint projeta separadamente. Basta reiniciar — sem reconstruir.',
  adminDiagBackendQueueSharedRemedyStepSet:
    'Defina as variáveis API_GATEWAY_SQS_* para que o gateway no próprio processo tenha a sua própria fila, endpoint e credenciais, em vez de herdar o SQS_QUEUE_URL sem prefixo que os workers leem.',
  adminDiagBackendQueueSharedRemedyStepSplit:
    'Não aponte ambas as metades para uma única fila à espera de distribuição. Uma fila entrega cada mensagem uma vez; dois consumidores nela dividem o tráfego, não o copiam.',
  adminDiagBackendQueueSharedRemedyStepConfirm:
    'Reinicie e confirme vendo as notificações chegar a um segundo dispositivo, em vez de voltar a ler esta linha — a linha indica a separação da configuração, e o que está de facto a verificar é a entrega.',
  adminDiagBackendQueueSharedRemedyBecauseInherited:
    'A implementação indicou que o gateway no próprio processo consome uma fila que não configurou para si.',
  adminDiagBackendQueueSharedRemedyBecauseMeasured:
    'Este estado exato foi medido em produção na stack compose incluída e custou cerca de quatro em cada cinco notificações em tempo real. Fica registado aqui porque nada no sistema o regista: ambos os consumidores são bem-sucedidos, em mensagens diferentes.',
}

export default adminBackendDiagnostics
