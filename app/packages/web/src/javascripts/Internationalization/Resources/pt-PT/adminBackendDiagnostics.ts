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
}

export default adminBackendDiagnostics
