const adminDiagnosticsEnvironment = {
  adminDiagEnvShapeHeading: 'Forma da implementação',
  adminDiagEnvShapeDescription:
    'Que tipo de implementação é esta, o que decide que soluções se aplicam. Nada aqui é um veredicto sobre se a implementação funciona — estas linhas são o contexto à luz do qual se leem todas as outras desta secção.',
  adminDiagEnvShapeHomeServer: 'contentor único (servidor doméstico)',
  adminDiagEnvShapeSelfHosted: 'pilha compose incluída',
  adminDiagEnvShapeUnset: 'iniciado fora dos pontos de entrada fornecidos',
  adminDiagEnvShapeOther: 'MODE não reconhecido, comporta-se como não definido',
  adminDiagEnvShapeUnreportedNote:
    'Esta compilação do servidor não comunica a sua topologia, pelo que todas as soluções desta secção recorrem a conselhos genéricos. Isso é dito em vez de escondido: um conselho escolhido para uma topologia presumida é a resposta errada e confiante que este painel existe para eliminar.',
  adminDiagEnvModeNoteHomeServer:
    'Um único processo contém tudo. A porta de comandos duráveis é associada no próprio processo e incondicionalmente, pelo que nenhuma variável gRPC é lida nesta forma e este painel não recomendará nenhuma. O Redis também não é necessário para o tempo real: o estado de bilhetes, concessões e orçamento de sockets que uma frota partilharia não precisa de estar noutro lado.',
  adminDiagEnvModeNoteSelfHosted:
    'A pilha compose multicontentor fornecida. O ramo gRPC É alcançável aqui, mas apenas quando SERVICE_PROXY_TYPE resulta exatamente em "grpc" — o que o supervisor agora decide por si, com um motivo, comunicado no bloco seguinte.',
  adminDiagEnvModeNoteUnset:
    'Nenhum MODE, o que indica um processo iniciado fora dos pontos de entrada fornecidos — um yarn start simples ou um ambiente de testes — e não uma implementação normal. Os conselhos dependentes da topologia continuam a ser derivados dos outros campos, mas esta é a única forma cujas soluções nunca foram postas à prova numa implementação real.',
  adminDiagEnvModeNoteOther:
    'MODE tem um valor que esta compilação não reconhece. O contentor comporta-se como se não estivesse definido, e o próprio valor é recusado em vez de impresso.',
  adminDiagEnvModeRawNote:
    'A definição em bruto por trás da linha acima, mostrada porque é o que um operador procura no ficheiro compose. Um valor não reconhecido é reduzido a "other" e nunca é repetido.',
  adminDiagEnvGrpcAppliesLabel: 'As variáveis gRPC aplicam-se aqui',
  adminDiagEnvGrpcAppliesNote:
    'O único campo que impede este painel de recomendar uma variável que esta implementação nunca lê. Num contentor único, o bloco de construção gRPC é o outro ramo da verificação de servidor doméstico, pelo que nenhuma variável de ambiente o alcança — e a porta de comandos duráveis é associada no próprio processo de qualquer forma, razão pela qual nada se perde.',
  adminDiagEnvProxySettingNote:
    'Só a cadeia exata "grpc" seleciona o ramo gRPC. Os outros dois valores documentados são deliberados, não erros, e são comunicados tal como são: "http" fixa explicitamente os proxies HTTP e "auto" é a predefinição autoconfigurável que o script de instalação escreve. Leia qualquer um deles em conjunto com a linha de decisão do bloco seguinte: desde que a via passou a ser autoconfigurável, nem "auto" nem "unset" significam que ninguém decidiu — significam que o resolvedor decidiu e registou porquê.',
  adminDiagEnvProxyBoundLabel: 'Proxy de serviço em uso',
  adminDiagEnvProxyBoundNote:
    'O ramo que realmente correu quando o contentor foi configurado, não uma nova dedução das condições. É um facto do ARRANQUE e não pode mudar depois, que é exatamente por que existem os contadores de execução do bloco seguinte.',
  adminDiagEnvCacheNote:
    '"memory" suprime totalmente a associação ao Redis, pelo que REDIS_URL não é lido enquanto estiver assim definido. Num contentor único isto é forçado para memória de propósito e não é um erro de configuração.',
  adminDiagEnvRedisBoundLabel: 'Cliente Redis associado',
  adminDiagEnvRedisBoundNote:
    'Se existe um cliente Redis neste contentor. Deliberadamente informativo: "não" é esperado e correto num contentor único, onde o estado partilhado em tempo real vive no único processo que detém os sockets, e só tem significado numa implementação com várias réplicas.',
  adminDiagEnvSyncSwitchLabel: 'Interruptor da sincronização em tempo real',
  adminDiagEnvSyncSwitchNote:
    'WEBSOCKET_SYNC_ENABLED. Só a cadeia exata "false" desliga a via, e é um corte deliberado — alguém desligou a via. Qualquer outro valor não vazio impede o gateway de arrancar, pelo que não pode ser a causa de uma via que corre mas está avariada. O que o socket está realmente a fazer cabe à secção WebSocket comunicar; esta linha mostra apenas a definição.',
  adminDiagEnvUptimeLabel: 'Tempo desde o arranque deste processo',
  adminDiagEnvUptimeNote:
    'A resposta a "alterei a definição e reiniciei — ficou aplicada?", a pergunta mais frequente nesta área. Uma duração em vez de um instante de arranque: a questão é se o reinício aconteceu depois da alteração, e uma duração responde sem colocar um relógio num relatório público. Este é o processo do GATEWAY; o processo de autenticação tem a sua própria linha abaixo, porque os dois diferem exatamente quando uma metade reiniciou sozinha — o estado em que uma definição ficou aplicada num contentor e não no outro. Leia a linha abaixo em comparação com esta, e não cada uma isoladamente.',
  adminDiagEnvAuthUptimeLabel: 'Tempo desde o arranque do processo de autenticação',
  adminDiagEnvAuthUptimeNote:
    'A mesma pergunta feita à outra metade. Uma grande diferença entre esta linha e a de cima não é uma falha em si — os contentores reiniciam de forma independente — mas é o facto que explica uma definição que "não ficou aplicada": um processo releu a configuração e o outro não. Ausente sempre que a sonda de execução da autenticação não respondeu, como indica a linha da sonda; no contentor único a autenticação não tem ouvinte HTTP e isto está ausente por conceção.',
  adminDiagEnvAuthProbeLabel: 'Leitura de execução da autenticação',
  adminDiagEnvAuthProbeNote:
    'Se o gateway conseguiu ler a rota de execução do processo de AUTENTICAÇÃO, de onde vêm os dois atributos efetivos do cookie, o interruptor de sessões antigas e o tempo de atividade da própria autenticação. NÃO tem veredicto em nenhum estado: no contentor único incluído, a autenticação corre no próprio processo sem ouvinte HTTP, pelo que uma ligação que não se completa é correta aí, e saber se o SERVIÇO de autenticação está ativo cabe à sonda da secção Base de dados e comunicações internas, não a esta.',
  adminDiagEnvAuthProbeUnreported:
    'Nada foi comunicado sobre isto: um servidor anterior a este bloco, que é também a razão por que as quatro linhas que dependem dele estão ausentes.',
  adminDiagEnvAuthProbeUnrecognised:
    'O servidor comunicou um resultado que esta compilação não sabe nomear, e o próprio valor é recusado em vez de impresso. A lacuna está no CLIENTE; uma atualização do cliente dá-lhe nome.',
  adminDiagEnvAuthProbeAnswered:
    'O processo de autenticação respondeu na sua rota de execução, pelo que os quatro factos da autenticação abaixo foram lidos do processo que os detém.',
  adminDiagEnvAuthProbeUnreachable:
    'A ligação não se completou. NORMAL NO CONTENTOR ÚNICO, onde a autenticação corre no próprio processo e não tem qualquer ouvinte HTTP — aí as linhas abaixo estão ausentes por conceção, não por falha. Numa implementação multicontentor significa que o serviço de autenticação não respondeu no endereço que este gateway sonda, e saber se esse serviço está ativo cabe à linha da secção Base de dados e comunicações internas, não a esta.',
  adminDiagEnvAuthProbeNotConfigured:
    'Este gateway não tem endereço de sonda da autenticação, pelo que nada foi contactado. Os quatro factos abaixo não podem ser lidos nesta implementação e a sua ausência é explicada em vez de deixada em branco.',
  adminDiagEnvAuthProbeUnreadable:
    'A autenticação respondeu e o corpo não trazia nada que este gateway pudesse admitir: uma autenticação anterior à rota, ou outra coisa a responder nessa porta. O gateway lê esse corpo por lista de permissões, pelo que uma resposta ilegível não produz campos, em vez de campos de origem desconhecida.',
  adminDiagEnvTransportHeading: 'Transporte do backend durável',
  adminDiagEnvTransportDescription:
    'Como este gateway chega ao backend durável, porque foi escolhido esse transporte e se está realmente a ser usado. O ramo do arranque e os contadores de execução estão aqui de propósito: cada um deles, sozinho, já foi lido como saudável numa implementação que não o estava.',
  adminDiagEnvDecisionLabel: 'Porque foi escolhido este transporte',
  adminDiagEnvDecisionNote:
    'A via autoconfigurável regista QUE condição recusou o gRPC, e esse motivo é a diferença entre uma implementação onde o HTTP é correto ("not-colocated": não há um servidor de sincronização no mesmo local com quem falar gRPC) e uma onde algo está errado ("syncing-grpc-unreachable": foi configurado um destino e a porta não respondeu). É também a única coisa na comunicação que transporta a medição do segredo interno feita pelo resolvedor: "no-secret" é o resolvedor a recusar porque esse segredo era demasiado curto, que é o que a linha do limiar abaixo lê.',
  adminDiagEnvDecisionUnreported:
    'Nada foi comunicado sobre isto aqui. O campo faz parte do bloco de implementação, pelo que se trata de um servidor anterior a ele e não de um facto que ninguém publica — e o motivo está por determinar, o que não equivale a a variável não estar definida.',
  adminDiagEnvDecisionUnset:
    'Esta implementação indica que NENHUM INICIADOR REGISTOU UMA DECISÃO, o que é um facto diferente de o motivo estar por determinar. É uma imagem anterior à correção da exportação, ou um gateway iniciado fora do supervisor fornecido — um arranque simples ou um ambiente de testes — onde o resolvedor não corre de todo. Nada está errado com o transporte com base nesta linha.',
  adminDiagEnvDecisionOther:
    'O iniciador registou um código que o seu próprio gateway não sabia nomear, pelo que o servidor o reduziu a este valor sentinela em vez de transmitir o valor. O registo de arranque indica o código em bruto.',
  adminDiagEnvDecisionUnrecognised:
    'O servidor comunicou um código de decisão que esta compilação não sabe nomear, e o próprio valor é recusado em vez de impresso. A lacuna está no CLIENTE: é uma atualização do cliente que lhe dá nome, e entretanto o registo de arranque do servidor indica-o.',
  adminDiagEnvSecretLabel: 'Segredo interno de autenticação gRPC',
  adminDiagEnvSecretSufficient: 'pelo menos 32 bytes',
  adminDiagEnvSecretTooShort: 'definido, com menos de 32 bytes',
  adminDiagEnvSecretUnmeasured: '(comprimento não determinado)',
  adminDiagEnvSecretThresholdUnreported: '(limiar não determinado: nenhuma decisão de via comunicada)',
  adminDiagEnvSecretNote:
    'Três estados, nunca um comprimento e nunca o valor. Um segredo com menos de 32 bytes conta como NÃO CONFIGURADO para o adaptador durável, que então nunca fica pronto — por isso um segredo curto e um ausente têm a mesma consequência e correções completamente diferentes. "Pelo menos 32 bytes" é comunicado como indeterminado de propósito: passar no comprimento é necessário mas não suficiente, porque o gateway e o servidor de sincronização têm também de ter o MESMO segredo, e dois segredos válidos que não coincidem falham exatamente como um segredo curto.',
  adminDiagEnvSecretUnreportedNote:
    'A verificação do limiar não correu aqui, e esta linha di-lo em vez de deixar um espaço em branco onde a resposta deveria estar. Quem mede este segredo face ao mínimo é o resolvedor de via do arranque, e a única forma de a sua resposta chegar a este painel é a DECISÃO da via — um enum fechado, um de cujos membros é o resolvedor a recusar porque o segredo era demasiado curto. Esta implementação não comunicou nenhuma decisão que esta linha possa ler, o que é uma de duas coisas: um servidor anterior ao campo, ou um servidor a indicar que nenhum iniciador registou uma decisão — um gateway iniciado fora do supervisor fornecido, onde o resolvedor nunca corre. A linha de decisão acima diz qual. O facto em falta é um membro de enum, não uma medição: este painel nunca lê o segredo, nunca o recebe e não o poderia medir se o recebesse. Até chegar uma decisão, só a presença é observada, e é comunicada como o indício indireto que é.',
  adminDiagEnvSecretUnmeasuredNote:
    'O resolvedor de via do arranque terminou antes de chegar ao teste de comprimento nesta implementação, pelo que só a presença foi observada.',
  adminDiagEnvSecretInProcessEvidence:
    'O servidor indica o seu proxy de serviço como direct-call: o gateway chama o backend durável no próprio processo, pelo que nenhum segredo gRPC interno é lido e não há nenhum para avaliar.',
  adminDiagEnvSecretObserved:
    'a medição do segredo pelo resolvedor de via do arranque como igual ou superior ao mínimo de 32 bytes',
  adminDiagEnvSecretClaim: 'a partilha do mesmo segredo pelo gateway e pelo servidor de sincronização',
  adminDiagEnvPresenceObserved: 'a definição de {{key}} com um valor não vazio',
  adminDiagEnvPresenceClaim: 'a aceitação desse valor por esta implementação',
  adminDiagEnvSecretOriginLabel: 'Origem do segredo gRPC interno',
  adminDiagEnvSecretOriginSupplied:
    'O operador forneceu o segredo, pelo que é um valor que detém e pode rodar na sua própria configuração, em vez de um que vive num volume. É o estado que sobrevive a todos os reinícios e a todas as reposições de volume. Continua a não dizer nada sobre se o servidor de sincronização tem o MESMO valor, que é a linha acima.',
  adminDiagEnvSecretOriginPersisted:
    'O segredo foi relido do caminho de persistência do iniciador, pelo que sobrevive a um reinício. Convém distingui-lo de "supplied": rodá-lo significa substituir um ficheiro num volume, não editar uma variável, e uma reposição do volume criará um novo.',
  adminDiagEnvSecretOriginMintedPersisted:
    'O iniciador criou o segredo e guardou-o, pelo que sobrevive a um reinício. É o estado normal de uma implementação que ninguém configurou à mão, e é correto.',
  adminDiagEnvSecretOriginMintedEphemeral:
    'O ESTADO QUE PARECE UM SUCESSO. O iniciador criou um segredo e não o conseguiu guardar, pelo que existe durante a vida deste processo e em mais nenhum lado. Está correto neste momento e deixa de estar no instante em que uma metade da implementação reinicia sem a outra: as duas metades passam a ter segredos válidos que não coincidem, o que falha exatamente como um segredo curto — a ligação é estabelecida e a prontidão nunca chega — e nada regista a divergência.',
  adminDiagEnvSecretOriginNotColocated:
    'Não há um servidor de sincronização no mesmo local com quem partilhar um segredo de comandos duráveis, pelo que o iniciador não preparou nenhum. Correto e não em falta: é a mesma forma de implementação que torna o HTTP o transporte certo, e nenhum valor definido aqui o mudaria.',
  adminDiagEnvSecretOriginMintFailed:
    'O iniciador não recebeu nenhum segredo, não tinha nenhum guardado e não conseguiu criar um. O adaptador durável não tem com que se autenticar, pelo que a porta de comandos duráveis nunca fica pronta e a sincronização de notas é retida enquanto o socket transporta tudo o resto.',
  adminDiagEnvSecretOriginUnset:
    'Nenhum iniciador registou um estado. Trata-se de uma imagem anterior à correção que fez o iniciador EXPORTAR as suas decisões — até então o valor era definido na shell do próprio iniciador e nenhum processo filho, incluindo o gateway, o via — ou de um gateway iniciado fora do supervisor fornecido, onde o iniciador não corre de todo. Não é uma afirmação de que nenhum segredo foi preparado.',
  adminDiagEnvSecretOriginOther:
    'O INICIADOR registou um estado que o seu próprio gateway não sabia nomear, que é o que este código representa: o servidor reduziu-o em vez de transmitir o valor. Nada se sabe sobre o segredo para além da linha acima.',
  adminDiagEnvSecretOriginUnrecognised:
    'O servidor comunicou um estado de origem que esta compilação não sabe nomear, e o próprio valor é recusado em vez de impresso. A lacuna está no CLIENTE: um servidor mais recente conhece um estado que este não conhece, pelo que é uma atualização do cliente que o explica, e entretanto o registo de arranque do servidor indica-o.',
  adminDiagEnvSecretOriginUnreported:
    'Como surgiu o segredo de comandos duráveis de que a via SYNC_ITEMS do socket precisa — fornecido, relido de um caminho de persistência, criado ou não preparado de todo. Um estado, nunca o segredo e nunca o seu comprimento. Este servidor não comunicou nenhum: ou é anterior ao campo, ou é anterior à correção que fez o iniciador exportar as suas decisões para o processo do gateway.',
  adminDiagEnvGrpcHealthLabel: 'Estado do transporte gRPC',
  adminDiagEnvGrpcHealthHttpConfig: 'HTTP por configuração',
  adminDiagEnvGrpcHealthInProcess: 'no próprio processo, sem transporte',
  adminDiagEnvGrpcHealthNoFallback: 'gRPC, nenhum recurso registado',
  adminDiagEnvGrpcHealthServingHttp: 'gRPC associado, a servir por HTTP',
  adminDiagEnvGrpcHealthNote:
    'A linha que a topologia do arranque não conseguia produzir. "Proxy de serviço em uso" é registado uma vez, quando o contentor é configurado, pelo que um ouvinte gRPC que morra depois deixa-o a indicar "grpc" para sempre enquanto todas as chamadas são servidas por HTTP. Lidos com os contadores por chamada abaixo, distinguem-se três estados onde antes havia dois — e "nenhum recurso registado" é comunicado como indeterminado porque um gateway inativo tem a mesma leitura que um saudável.',
  adminDiagEnvGrpcHealthObserved:
    'a ausência de qualquer chamada gRPC que tenha recorrido ao HTTP desde o arranque deste processo',
  adminDiagEnvGrpcHealthClaim: 'o transporte efetivo de chamadas pela via gRPC',
  adminDiagEnvDegradedCallsLabel: 'Chamadas servidas por HTTP em vez de gRPC',
  adminDiagEnvDegradedCallsNote:
    'Uma tentativa gRPC falhou de forma segura para repetição e o transporte HTTP assumiu a chamada. O pedido foi servido; o que se perde é a convicção do operador de que está em gRPC. Uma contagem de zero é informativa e não saudável, porque um gateway inativo produz o mesmo zero.',
  adminDiagEnvRefusedCallsLabel: 'Chamadas recusadas em vez de repetidas',
  adminDiagEnvRefusedCallsNote:
    'Uma tentativa gRPC falhou e uma segunda entrega por HTTP não teria sido segura — uma escrita sem nada com que a desduplicar, numa classe de falha que não consegue provar que a escrita não foi já aplicada. Estes pedidos FALHARAM, e esse é o resultado pretendido: uma escrita duplicada materializa-se como uma nota em cópia de conflito, o que é pior do que um erro que o cliente volta a tentar. O número está aqui para que uma contagem de degradação não possa ser lida como o gateway tendo absorvido uma falha.',
  adminDiagEnvLastFailureLabel: 'Falha gRPC mais recente',
  adminDiagEnvLastFailureNote:
    '"channel-unavailable" é o ouvinte ter desaparecido, e é a leitura habitual. "method-unimplemented" significa que os dois lados discordam sobre o protocolo, o que nenhum reinício corrige. "application" significa que o backend respondeu assim deliberadamente, e nenhuma mudança de transporte ajuda.',
  adminDiagEnvLastLaneLabel: 'Via da falha gRPC mais recente',
  adminDiagEnvLastLaneNote:
    'Que caminho de chamada falhou. "session-validation" degrada todos os pedidos autenticados neste gateway; "items-sync" degrada apenas a sincronização de notas. São mantidos separados porque o primeiro é um sintoma de toda a implementação e o segundo não.',
  adminDiagEnvLastAgeLabel: 'Tempo desde a última falha gRPC',
  adminDiagEnvLastAgeNote:
    'Há quanto tempo, não quando. Uma falha com dez segundos é uma falha em curso; uma que aconteceu há horas e não se repetiu é história — e os contadores ao lado não se repõem sozinhos.',
  adminDiagEnvNoFailureEvidence:
    'O gateway comunicou os seus contadores de recurso gRPC e ambos estão a zero, pelo que não há nenhuma falha para esta linha descrever.',
  adminDiagEnvSecretTooShortTitle: 'O segredo interno de autenticação gRPC é mais curto do que o mínimo',
  adminDiagEnvSecretAbsentTitle: 'O segredo interno de autenticação gRPC não está definido',
  adminDiagEnvSecretShortDetail:
    'A porta de comandos duráveis conta um segredo com menos de 32 bytes como não configurado e nunca fica pronta, pelo que a sincronização de notas é retida enquanto o socket continua ativo e transporta tudo o resto. É um facto de configuração; o que o socket está realmente a anunciar cabe à secção WebSocket comunicar, e não é repetido aqui.',
  adminDiagEnvSecretEphemeralTitle: 'O segredo de comandos duráveis só existe neste processo',
  adminDiagEnvSecretMintFailedTitle: 'O iniciador não conseguiu obter um segredo de comandos duráveis',
  adminDiagEnvSecretEphemeralDetail:
    'O iniciador criou o segredo e não o conseguiu guardar, pelo que está correto exatamente enquanto este processo viver. Deixa de estar no instante em que uma metade da implementação reinicia sem a outra: as duas metades passam a ter segredos válidos que não coincidem, o que falha exatamente como um segredo curto — a prontidão nunca chega — e nada regista a divergência. É o estado que, visto de fora, parece uma implementação a funcionar.',
  adminDiagEnvSecretMintFailedDetail:
    'Nada foi fornecido, nada foi guardado e a criação falhou, pelo que o adaptador durável não tem credencial e nunca fica pronto. A sincronização de notas é retida enquanto o socket continua ativo e transporta colaboração, RPC da API, convites e ficheiros, razão pela qual todos os outros painéis parecem saudáveis.',
  adminDiagEnvListenerTitle: 'Um ouvinte gRPC que este gateway contacta não respondeu',
  adminDiagEnvListenerDetail:
    'O resolvedor de via sondou o destino configurado no arranque, não obteve resposta e manteve o HTTP em vez de selecionar um transporte sem alternativa. É o comportamento correto, e é também a razão por que as variáveis gRPC desta implementação parecem configuradas e não fazem nada.',
  adminDiagEnvServingHttpTitle: 'Este gateway associou o gRPC e está a servir por HTTP',
  adminDiagEnvServingHttpDetail:
    'Pelo menos uma chamada recorreu ao HTTP. A topologia do arranque continua a indicar um proxy gRPC associado — corretamente, porque foi isso que aconteceu no arranque — pelo que este estado é invisível em todo o lado exceto nestes contadores.',
  adminDiagEnvRefusedTitle: 'Houve chamadas que falharam em vez de serem repetidas por HTTP',
  adminDiagEnvRefusedDetail:
    'Uma segunda entrega destas chamadas poderia ter duplicado uma escrita, pelo que o gateway expôs a falha em vez de a absorver. Os pedidos falharam e os clientes viram erros. É a troca pretendida e tem de continuar visível, porque uma contagem de degradação, sozinha, lê-se como uma falha que foi resolvida.',
  adminDiagEnvRemedyRestartBoth: 'Reinicie ambos os contentores e volte a ler este painel.',
  adminDiagEnvRemedyShortSummary:
    'O segredo interno de autenticação gRPC não é utilizável, pelo que a porta de comandos duráveis nunca fica pronta. Defina-o com pelo menos 32 bytes, igual nos dois lados. Basta reiniciar — não é preciso recompilar.',
  adminDiagEnvRemedyShortStepSet:
    'Defina SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET com um valor aleatório forte de pelo menos 32 bytes.',
  adminDiagEnvRemedyShortStepSame:
    'Defina o MESMO valor no servidor de sincronização. Dois segredos válidos que não coincidem falham exatamente como um segredo curto: a ligação é estabelecida e a prontidão nunca chega.',
  adminDiagEnvRemedyShortStepMinimum:
    'Abaixo de 32 bytes, o adaptador conta o segredo como não configurado. Não há meio-termo, e nenhuma linha de registo indica o comprimento.',
  adminDiagEnvRemedyShortBecausePresent:
    'A variável ESTÁ definida, e o resolvedor de via do arranque mediu-a abaixo do mínimo de 32 bytes. É o estado em que o conselho habitual de "configurar o segredo" parece já cumprido.',
  adminDiagEnvRemedyShortBecauseAbsent:
    'A variável não está definida, e o resolvedor de via do arranque registou isso como o motivo por que recusou a via gRPC.',
  adminDiagEnvRemedyShortBecauseNoLength:
    'Nenhum comprimento é mostrado neste ecrã nem no relatório copiável, deliberadamente: o limiar é o facto de diagnóstico, o comprimento é um facto sobre um segredo.',
  adminDiagEnvRemedyEphemeralSummary:
    'O segredo de comandos duráveis foi criado apenas para este processo e nunca guardado, pelo que muda no próximo arranque. Forneça-o explicitamente ou torne o seu caminho de persistência gravável. Basta reiniciar — não é preciso recompilar.',
  adminDiagEnvRemedyMintFailedSummary:
    'O iniciador não conseguiu obter nem criar um segredo de comandos duráveis, pelo que a porta de comandos duráveis nunca fica pronta. Forneça um explicitamente. Basta reiniciar — não é preciso recompilar.',
  adminDiagEnvRemedyDurableStepSet:
    'Defina SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET com um valor aleatório forte de pelo menos 32 bytes, no local que esta implementação realmente lê — na pilha compose incluída é o .env que o compose encaminha, não diretamente o ambiente do contentor.',
  adminDiagEnvRemedyDurableStepSame:
    'Defina o MESMO valor no servidor de sincronização. Um segredo fornecido é o único estado que não depende de nada sobreviver a um reinício.',
  adminDiagEnvRemedyDurableStepVolumeEphemeral:
    'Se preferir que o contentor continue a criá-lo, monte com permissão de escrita o volume de dados onde o iniciador o guarda. Uma criação efémera não é um estado estável seguro: está correta até uma metade reiniciar sem a outra, e então os dois lados têm segredos válidos que não coincidem.',
  adminDiagEnvRemedyDurableStepVolumeFailed:
    'Se preferir que o contentor o crie, monte com permissão de escrita o volume de dados onde o iniciador o guarda. Nada foi criado aqui, pelo que uma montagem só de leitura ou ausente é a primeira coisa a verificar.',
  adminDiagEnvRemedyDurableBecauseEphemeral:
    'O iniciador registou que criou o segredo e não o conseguiu guardar. Isso é comunicado como um estado e nunca como um valor, e este painel nunca recebe o próprio segredo.',
  adminDiagEnvRemedyDurableBecauseFailed:
    'O iniciador registou que a criação do segredo falhou. Isso é comunicado como um estado e nunca como um valor, e este painel nunca recebe o próprio segredo.',
  adminDiagEnvRemedyDurableBecauseHealthy:
    'É a falha que, vista de fora, parece saudável: o socket continua ativo e transporta tudo exceto a sincronização de notas, que é retida em vez de recusada.',
  adminDiagEnvRemedyListenerSummary:
    'Um ouvinte gRPC que este gateway contacta não respondeu, pelo que o resolvedor de via manteve o HTTP. Nada NESTE contentor o resolve — a ação é no serviço que devia estar à escuta, e resolve-se sozinha assim que ele responder.',
  adminDiagEnvRemedyListenerStepAuth:
    'Verifique se o servidor de autenticação está ativo e se o seu ouvinte gRPC é alcançável a partir do contentor do gateway.',
  adminDiagEnvRemedyListenerStepSyncing:
    'Verifique se o servidor de sincronização está ativo e se o seu ouvinte gRPC é alcançável a partir do contentor do gateway.',
  adminDiagEnvRemedyListenerStepNoForce:
    'Não defina SERVICE_PROXY_TYPE=grpc à mão para o forçar. O resolvedor recusou o gRPC precisamente porque o ouvinte não respondeu, e forçá-lo remove a alternativa HTTP que está neste momento a transportar todas as chamadas.',
  adminDiagEnvRemedyListenerStepReread:
    'Volte a ler este painel quando o ouvinte responder. O resolvedor corre de novo no próximo arranque do contentor, e o recurso por chamada recupera sem ele.',
  adminDiagEnvRemedyListenerBecauseDecision:
    'O resolvedor de via do arranque registou "{{decision}}", que só define depois de um destino ter sido configurado e a porta não ter respondido.',
  adminDiagEnvRemedyListenerBecauseHttp:
    'Entretanto, o HTTP está a transportar as chamadas, razão pela qual isto se manifesta como latência e uma operação retida e não como um erro.',
  adminDiagEnvRemedyServingSummary:
    'Este gateway associou o proxy gRPC e mesmo assim está a servir chamadas por HTTP. A topologia do arranque não o consegue mostrar — foi registada antes de o ouvinte desaparecer — pelo que estes contadores são o único local onde aparece.',
  adminDiagEnvRemedyServingStepListener:
    'Verifique o ouvinte gRPC no serviço indicado na linha da via: um ouvinte que morreu depois do arranque deste contentor deixa a linha do proxy associado a indicar "grpc" para sempre.',
  adminDiagEnvRemedyServingStepRefused:
    'Leia a linha de chamadas recusadas ao lado desta. Uma chamada degradada foi reentregue por HTTP e depois teve êxito ou falhou por si; uma chamada RECUSADA falhou de imediato, porque uma segunda entrega arriscaria duplicar uma escrita.',
  adminDiagEnvRemedyServingStepRestart:
    'Nada aqui exige uma alteração de configuração. Se o ouvinte estiver saudável e a contagem for histórica, reinicie o gateway para limpar os contadores e confirmar.',
  adminDiagEnvRemedyServingBecauseTopology:
    'A topologia indica um proxy de serviço gRPC associado e o registo de execução indica pelo menos uma chamada servida por HTTP em vez disso.',
  adminDiagEnvRemedyServingBecauseInvisible:
    'Estes dois factos em conjunto são o estado que antes era invisível: "HTTP por configuração" e "gRPC saudável" já se distinguiam, e "gRPC associado, a servir por HTTP" não.',
  adminDiagEnvRemedyRefusedSummary:
    'Algumas chamadas gRPC internas falharam e não foram repetidas por HTTP. Analise a via e a classe de falha comunicadas; estes contadores de chamadas recusadas não estabelecem que o HTTP tenha transportado qualquer chamada.',
  adminDiagEnvRemedyRefusedStepLogs:
    'Faça corresponder a via e a classe de falha comunicadas aos registos do serviço na hora da falha. Uma falha do servidor pode ser uma exceção dentro de um serviço alcançável.',
  adminDiagEnvRemedyRefusedStepSeparate:
    'Mantenha as chamadas recusadas separadas das chamadas servidas por HTTP. O gateway não repete uma chamada quando uma segunda entrega poderia duplicar os seus efeitos.',
  adminDiagEnvRemedyRefusedStepReread:
    'Volte a ler os contadores depois de corrigir a causa. As recusas históricas podem continuar registadas enquanto as verificações atuais passam.',
  adminDiagEnvRemedyRefusedBecause:
    'O registo de execução registou pelo menos uma chamada recusada em vez de repetida.',
  adminDiagEnvSessionHeading: 'Sessões e cookies',
  adminDiagEnvSessionDescription:
    'Como é mantida uma sessão iniciada, que é onde uma implementação aparentemente perfeita falha no último passo. Os dois atributos do cookie são comunicados como valores efetivos e não como presença, porque ambos são ATIVOS por predefinição e uma leitura de presença daria o resultado ao contrário.',
  adminDiagEnvFlagOn: 'ativo',
  adminDiagEnvFlagOff: 'inativo',
  adminDiagEnvCookieSecureLabel: 'Atributo Secure do cookie',
  adminDiagEnvCookieSecureNote:
    'O valor EFETIVO, lido dos atributos que o processo de autenticação realmente coloca no cookie de sessão — não se COOKIE_SECURE está definido. Essa distinção é toda a razão de se perguntar ao servidor: a variável é true por predefinição quando não definida, pelo que "não definido" e "inativo" são respostas opostas e um booleano de presença inverteria o diagnóstico. Também não é observável a partir daqui: o cookie de sessão é HttpOnly, e os atributos de um cookie nunca são expostos a uma página, mesmo quando o cookie o é. Inativo é legítimo num teste local em HTTP simples e errado em tudo o que seja acessível de outro lado.',
  adminDiagEnvCookieSecurePlainHttp:
    'ESTA página foi servida por HTTP simples, onde "inativo" é a definição de que o início de sessão precisa: um navegador não envia de todo um cookie Secure por HTTP. Por isso não conta contra esta implementação — o que lhe falta é HTTPS, que a secção Navegador comunica.',
  adminDiagEnvCookiePartitionedLabel: 'Atributo Partitioned do cookie',
  adminDiagEnvCookiePartitionedNote:
    'Particionamento CHIPS, também o atributo EFETIVO e não a variável, e também true por predefinição quando não definido. O atributo Partitioned EXIGE Secure: um navegador que vê um sem o outro descarta o cookie inteiro e não apenas o atributo, pelo que a sessão nunca é guardada, em silêncio. Nada regista um erro em nenhum dos lados, e foi assim que isto avariou o arranque rápido uma vez.',
  adminDiagEnvE2eLabel: 'Modo de testes ponta a ponta',
  adminDiagEnvE2eNote:
    'E2E_TESTING força sessões antigas por CABEÇALHO para todos os utilizadores desta implementação. Uma implementação real a correr com isto ativo está num modo onde as falhas de sessões por cookie não podem ocorrer — o que vale a pena saber a dobrar, porque também significa que um conjunto de testes ponta a ponta verde não prova nada sobre sessões por cookie.',
  adminDiagEnvSessionFlagsLabel: 'Atributos efetivos do cookie e do modo de sessão',
  adminDiagEnvSessionFlagsNoteUnreported:
    'Três atributos, nomeados aqui em vez de mostrados como três linhas vazias: os atributos Secure e Partitioned efetivos no cookie de sessão, e se E2E_TESTING está a forçar sessões antigas por cabeçalho. Os três são lidos pelo processo de AUTENTICAÇÃO e chegam pela sua rota de execução, pelo que estão ausentes em conjunto e por um único motivo — que a linha "Leitura de execução da autenticação" acima indica. Nada comunicou esse resultado também, pelo que se trata de um servidor anterior a todo o bloco. Cada um aparece como linha própria assim que a rota responder. A presença das variáveis não os substituiria: ambos os atributos do cookie são ATIVOS por predefinição quando não definidos, pelo que "não definido" e "inativo" são respostas opostas e uma leitura de presença inverteria o diagnóstico. Não podem ser observados a partir do navegador — o cookie de sessão é HttpOnly, e os atributos de um cookie nunca são expostos a uma página.',
  adminDiagEnvSessionFlagsNoteReported:
    'Três atributos, nomeados aqui em vez de mostrados como três linhas vazias: os atributos Secure e Partitioned efetivos no cookie de sessão, e se E2E_TESTING está a forçar sessões antigas por cabeçalho. Os três são lidos pelo processo de AUTENTICAÇÃO e chegam pela sua rota de execução, pelo que estão ausentes em conjunto e por um único motivo — que a linha "Leitura de execução da autenticação" acima indica. Esse resultado é comunicado acima; no contentor único incluído, onde a autenticação não tem ouvinte HTTP, estes três estão ausentes por conceção e não por falha. Cada um aparece como linha própria assim que a rota responder. A presença das variáveis não os substituiria: ambos os atributos do cookie são ATIVOS por predefinição quando não definidos, pelo que "não definido" e "inativo" são respostas opostas e uma leitura de presença inverteria o diagnóstico. Não podem ser observados a partir do navegador — o cookie de sessão é HttpOnly, e os atributos de um cookie nunca são expostos a uma página.',
  adminDiagEnvPartitionedTitle: 'O cookie de sessão pede Partitioned sem Secure',
  adminDiagEnvPartitionedDetail:
    'Nenhum navegador guardará este cookie. O início de sessão parece ter êxito e o pedido seguinte chega sem sessão, sem nada registado em lado nenhum — o navegador descarta o cookie, e o servidor só vê um pedido que não o traz.',
  adminDiagEnvE2eTitle: 'Esta implementação está a correr em modo de testes ponta a ponta',
  adminDiagEnvE2eDetail:
    'E2E_TESTING ativa FORCE_LEGACY_SESSIONS, pelo que todas as sessões desta implementação são sessões antigas por cabeçalho e não por cookie. É um mecanismo de autenticação diferente do que este fork disponibiliza, e quase de certeza não é o pretendido numa implementação real o suficiente para estar a ler este painel.',
  adminDiagEnvJwtTitle: 'AUTH_JWT_SECRET não está definido',
  adminDiagEnvJwtDetail:
    'Esta é a segunda causa de configuração de um socket que recusa tudo, e a que até agora não tinha nome neste ecrã: cada comando do socket revalida o token de sessão original antes de correr, pelo que um AUTH_JWT_SECRET vazio fecha a via por completo em vez de reter uma operação. É uma variável diferente do segredo gRPC interno acima e do segredo do token de ligação, com uma consequência diferente e a correção mais curta das três.',
  adminDiagEnvRemedyRestartAuth: 'Reinicie o serviço de autenticação e volte a iniciar sessão.',
  adminDiagEnvRemedyPartitionedSummary:
    'O cookie de sessão pede particionamento CHIPS sem Secure, que nenhum navegador guardará. Defina COOKIE_SECURE=true ou desative o particionamento. Basta reiniciar — não é preciso recompilar.',
  adminDiagEnvRemedyPartitionedStepSecure:
    'Defina COOKIE_SECURE=true e sirva a aplicação por HTTPS. É a correção certa em tudo o que não seja um teste local.',
  adminDiagEnvRemedyPartitionedStepHttp:
    'Para um teste em HTTP simples, defina antes COOKIE_PARTITIONED=false. O particionamento só é necessário quando a aplicação é incorporada noutro site.',
  adminDiagEnvRemedyPartitionedStepBoth:
    'Não deixe os dois como estão. O atributo Partitioned EXIGE Secure, e um navegador que vê um sem o outro descarta o cookie inteiro e não apenas o atributo — pelo que o início de sessão parece ter êxito e a sessão desaparece no pedido seguinte.',
  adminDiagEnvRemedyPartitionedBecauseFlags:
    'COOKIE_PARTITIONED resulta em true e COOKIE_SECURE resulta em false nesta implementação. Ambos são TRUE por predefinição quando não definidos, pelo que é um COOKIE_SECURE=false explícito que produz este par.',
  adminDiagEnvRemedyPartitionedBecauseQuickstart:
    'Esta combinação exata avariou o arranque rápido uma vez: nada regista um erro, porque o navegador descarta o cookie em silêncio e o servidor só vê um pedido sem ele.',
  adminDiagEnvRemedyE2eSummary:
    'E2E_TESTING está ativo, o que força sessões antigas por cabeçalho para todos os utilizadores desta implementação. Remova-o. Basta reiniciar — não é preciso recompilar.',
  adminDiagEnvRemedyE2eStepUnset:
    'Remova E2E_TESTING, ou defina-o com qualquer valor diferente da cadeia exata "true".',
  adminDiagEnvRemedyE2eStepRestart:
    'Reinicie o serviço de autenticação e volte a iniciar sessão — as sessões emitidas no modo antigo continuam a comportar-se assim até serem reemitidas.',
  adminDiagEnvRemedyE2eStepRead:
    'Leia o resto deste painel com isso em mente. Enquanto este atributo estiver ativo, a implementação está num modo onde as falhas de sessões por cookie não podem ocorrer, pelo que um diagnóstico limpo aqui não se aplica a uma implementação sem ele.',
  adminDiagEnvRemedyE2eBecauseFlag:
    'E2E_TESTING tem o valor "true", o que ativa FORCE_LEGACY_SESSIONS no contentor de autenticação.',
  adminDiagEnvRemedyE2eBecauseHarness:
    'É um interruptor de ambiente de testes. Numa implementação real muda o mecanismo de sessão para todos, e é a razão por que um conjunto de testes e2e inteiro pode estar verde em relação a sessões por cookie que nunca exercita.',
  adminDiagEnvIdentityHeading: 'Identidade da implementação',
  adminDiagEnvIdentityDescription:
    'Que compilação está realmente em produção. Passou para aqui a partir da Visão geral, onde era uma linha de cabeçalho sem solução ao lado e sem espaço para dizer que o seu único conselho tem uma armadilha.',
  adminDiagEnvIdentityPublished: 'publicada',
  adminDiagEnvIdentityUnstamped: 'explicitamente sem carimbo',
  adminDiagEnvIdentityNone: 'nenhuma identidade publicada',
  adminDiagEnvIdentityMalformed: 'marcador num formato não reconhecido',
  adminDiagEnvIdentityNote:
    'Se a compilação em execução consegue dizer que commit é. "Publicada" significa que os valores de execução e o marcador incluído na imagem coincidiram; qualquer outro valor significa que "a compilação em execução é a atual?" não pode ser respondido a partir daqui, que é a primeira pergunta de qualquer incidente. A revisão em si é a linha abaixo; a VERSÃO é impressa no relatório copiável sob o seu próprio título Deployment, admitida aí pelo formato.',
  adminDiagEnvRevisionLabel: 'Revisão da compilação',
  adminDiagEnvRevisionUnstamped: 'sem carimbo (indicado pela compilação)',
  adminDiagEnvRevisionNone: 'nenhuma publicada',
  adminDiagEnvRevisionNote:
    'O commit com que esta compilação foi carimbada, admitido pelo FORMATO: exatamente os 40 caracteres hexadecimais em minúsculas que o próprio app/Dockerfile valida, pela mesma regra com que os relatórios copiáveis o admitem. Qualquer outra coisa é retida em vez de impressa — o marcador é servido por aquilo que estiver à frente do pacote web, pelo que é uma entrada não fidedigna, e já expôs uma vez uma revisão com aspeto de segredo. Esta linha não tem veredicto próprio; é a linha acima que responde a "esta implementação consegue dizer que commit é".',
  adminDiagEnvUnstampedTitle: 'Esta implementação não publica uma identidade de compilação utilizável',
  adminDiagEnvUnstampedCauses:
    'Duas causas diferentes produzem isto e este painel não as consegue distinguir: a imagem pode ter sido compilada sem qualquer revisão, ou pode ter sido fornecida uma revisão com SRN_DEPLOY_VERSION vazio — caso em que a compilação incluiu uma versão derivada, a execução não calculou nenhuma, as duas não coincidiram e a identidade inteira foi descartada.',
  adminDiagEnvUnstampedRevisionSet:
    'SRN_DEPLOY_REVISION ESTÁ definido no ambiente deste contentor, o que é coerente com ambas as causas: defini-lo num contentor em execução nunca carimba uma imagem, pelo que não confirma nem exclui a segunda.',
  adminDiagEnvUnstampedRevisionUnset:
    'SRN_DEPLOY_REVISION não está definido no ambiente deste contentor, o que mais uma vez não resolve nada — o carimbo vive na imagem, não no ambiente.',
  adminDiagEnvUnstampedRevisionUnreported:
    'Nada foi comunicado sobre as variáveis de execução, pelo que não há provas aqui num sentido nem noutro.',
  adminDiagEnvUnstampedVersionUnset:
    'SRN_DEPLOY_VERSION não está definido, que é o estado que a segunda causa exige — e também o estado normal de uma imagem bem compilada, porque a compilação deriva a versão quando não lhe é dada.',
  adminDiagEnvUnstampedRebuild:
    'Trate a instrução de recompilação abaixo como necessária mas não suficiente: se já estava a ser passada uma revisão, passe também a versão, ou confirme que o servidor em execução a deriva.',
  adminDiagEnvUnstampedObserved: 'a ausência de uma identidade de implementação verificada publicada por este servidor',
  adminDiagEnvUnstampedClaim: 'qual das duas causas de uma identidade sem carimbo se aplica aqui',
  adminDiagEnvGroupRealtime: 'Transporte em tempo real',
  adminDiagEnvGroupRealtimeDescription:
    'Transporte em tempo real — O que o próprio handshake do socket precisa antes de deixar entrar um cliente.',
  adminDiagEnvGroupSharedState: 'Estado partilhado',
  adminDiagEnvGroupSharedStateDescription:
    'Estado partilhado — Estado de bilhetes, concessões de comandos e orçamento de sockets. A sincronização em tempo real não pode correr com uma cache no próprio processo.',
  adminDiagEnvGroupDurable: 'Configuração do backend durável',
  adminDiagEnvGroupDurableDescription:
    'Backend durável — Como o gateway chega ao servidor de sincronização, e como esse salto é autenticado.',
  adminDiagEnvGroupFiles: 'Via de ficheiros',
  adminDiagEnvGroupFilesDescription: 'Via de ficheiros — O que FILES_V1 precisa para sequer ser anunciado.',
  adminDiagEnvGroupFanOut: 'Distribuição de eventos',
  adminDiagEnvGroupFanOutDescription:
    'Distribuição de eventos — Opcional. Ausente em implementações de um só nó, que distribuem os eventos no próprio processo. Dois nomes de fila em vez de um: o que tem PREFIXO é o que dá ao gateway uma fila própria.',
  adminDiagEnvGroupIdentity: 'Variáveis de identidade da implementação',
  adminDiagEnvGroupIdentityDescription:
    'Identidade da implementação — Responde a "que compilação está em produção". Incluída no momento da compilação da imagem; veja a secção Implementação.',
  adminDiagEnvRelevanceRequired: '(obrigatória aqui)',
  adminDiagEnvRelevanceOptional: '(opcional)',
  adminDiagEnvRelevanceInert: '(nunca lida aqui)',
  adminDiagEnvRelevanceUnknown: '(relevância não determinada)',
  adminDiagEnvConfigRequiredNote:
    'Lida no ramo que esta topologia segue. Só se conhece a presença, razão pela qual uma leitura positiva é comunicada como indeterminada e não como saudável.',
  adminDiagEnvConfigInertNote:
    'Não é lida nesta topologia. Definida e inerte é o estado que vale a pena NOMEAR — o operador julga que está a fazer alguma coisa — e não prejudica nada por si só, pelo que não tem veredicto. A variável que esta topologia lê tem a sua própria linha, e é essa que tem veredicto.',
  adminDiagEnvConfigOptionalNote:
    'A ausência é uma configuração suportada aqui, pelo que esta linha não tem veredicto num sentido nem noutro.',
  adminDiagEnvConfigUnknownNote:
    'A presença da variável foi comunicada; se esta topologia a lê não foi, porque a própria topologia não foi comunicada. Não se afirma nada sobre se é relevante.',
  adminDiagEnvKeyGrpcUrlHomeServer:
    'Nunca é lida no modo de servidor doméstico: o backend durável é chamado no próprio processo, pelo que nenhum cliente gRPC é construído.',
  adminDiagEnvKeyGrpcUrlSetUnread:
    'Definida e NÃO lida: o ramo gRPC só corre quando SERVICE_PROXY_TYPE é exatamente "grpc".',
  adminDiagEnvKeyGrpcUrlUnread: 'Não é lida aqui: o ramo gRPC só corre quando SERVICE_PROXY_TYPE é exatamente "grpc".',
  adminDiagEnvKeyGrpcUrlRequired:
    'Lida sem predefinição quando SERVICE_PROXY_TYPE=grpc — o gateway não arranca sem ela.',
  adminDiagEnvKeySecretUnused: 'Só é usada pelo adaptador durável gRPC, que não é construído aqui.',
  adminDiagEnvKeySecretRequired:
    'Tem de ter pelo menos 32 bytes e ser idêntica no servidor de sincronização. Qualquer valor mais curto conta como não configurado e o adaptador durável nunca fica pronto.',
  adminDiagEnvKeyRedisUrlHomeServer:
    'Não é usada no modo de servidor doméstico: o contentor do gateway está fixado numa cache em memória, e a via em tempo real lê antes REDIS_HOST.',
  adminDiagEnvKeyRedisUrlMemorySet: 'Definida e NÃO lida: CACHE_TYPE=memory suprime totalmente a associação ao Redis.',
  adminDiagEnvKeyRedisUrlMemory: 'Não é lida enquanto CACHE_TYPE=memory suprimir a associação ao Redis.',
  adminDiagEnvKeyRedisUrlRequired: 'Esta é a variável que associa o Redis nesta topologia.',
  adminDiagEnvKeyRedisHostHomeSet:
    'Definida, pelo que a via em tempo real do servidor doméstico partilha o seu estado através deste Redis em vez de o manter no processo.',
  adminDiagEnvKeyRedisHostHome:
    'Não é necessária num contentor único: o estado em tempo real vive no único processo que detém os sockets. Defina-a apenas para guardar esse estado num Redis.',
  adminDiagEnvKeyRedisHostSet:
    'Definida, mas esta topologia só associa o Redis a partir de REDIS_URL — isto, por si só, não satisfaz a condição do Redis.',
  adminDiagEnvKeyRedisHost: 'Não é usada para a associação do gateway ao Redis nesta topologia; é REDIS_URL que o faz.',
  adminDiagEnvKeyRedisPort: 'Emparelhada com REDIS_HOST, que esta topologia não usa para a associação do gateway.',
  adminDiagEnvKeyGatewayQueueHomeSet:
    'Definida, e nada num contentor único precisa dela: esta forma impõe a distribuição de eventos no próprio processo, e um processo não pode dividir uma fila consigo próprio. Inofensiva.',
  adminDiagEnvKeyGatewayQueueHome:
    'Não é necessária num contentor único, que impõe a distribuição de eventos no próprio processo. Não há aqui nenhum consumidor irmão de quem receber uma fila própria.',
  adminDiagEnvKeyGatewayQueueSet:
    'Definida, o que prova que este gateway tem uma fila própria em vez da que os workers consomem. Apenas presença — nenhum endereço é lido — e não consegue mostrar que as duas filas são realmente diferentes, nem que existe um segundo consumidor.',
  adminDiagEnvKeyGatewayQueue:
    'Não definida, pelo que este gateway lê aquilo para que aponta o SQS_QUEUE_URL simples. Isso é correto numa implementação sem outro consumidor e é o defeito medido numa com workers: uma fila entrega cada mensagem uma vez, pelo que dois consumidores DIVIDEM o tráfego em vez de cada um o ver por inteiro. A secção Base de dados e comunicações internas lê este mesmo par como um estado de prefixo.',
  adminDiagEnvKeyFilesUrlHomeSet:
    'Definida, e um contentor único não precisa dela: a via de ficheiros do socket chega ao serviço de ficheiros neste mesmo processo.',
  adminDiagEnvKeyFilesUrlHome:
    'Não é necessária num contentor único: a via de ficheiros do socket chega ao serviço de ficheiros neste mesmo processo, sem endereço a configurar.',
  adminDiagEnvUnrecognisedHeading: 'Comunicado por um servidor mais recente',
  adminDiagEnvUnrecognisedDescription:
    'Configuração que este servidor comunica e para a qual esta compilação do cliente não tem orientação. Contada aqui, nunca nomeada.',
  adminDiagEnvUnrecognisedLabel: 'Variáveis que esta compilação não reconhece',
  adminDiagEnvUnrecognisedNote:
    'Variáveis comunicadas pelo servidor para as quais esta compilação não tem linha. Não são descartadas — uma variável desconhecida mas comunicada continua a ser uma prova — e não são nomeadas, porque as CHAVES de um mapa de presença são escolhidas pelo servidor tal como os seus valores seriam, e este painel alimenta um relatório feito para ser colado em público. Uma leitura diferente de zero é uma afirmação sobre o CLIENTE: esta compilação é mais antiga do que o servidor com que fala, pelo que não consegue dizer se essas variáveis importam nesta topologia, e é uma atualização do cliente que resolve isso.',
  adminDiagEnvPresenceHeading: 'Presença da configuração',
  adminDiagEnvPresenceDescription:
    'Que variáveis estão definidas, e quais delas esta topologia realmente lê. Nada foi comunicado para esta implementação.',
  adminDiagEnvPresenceEmpty:
    'Esta compilação do servidor não comunica qualquer presença de configuração, pelo que nenhuma variável pode ser marcada como obrigatória, opcional ou inerte. Atualize para uma compilação que comunique o seu bloco de implementação; até lá, os blocos acima são tudo o que se pode saber.',
  adminDiagEnvVerdictHeading: 'Veredicto da configuração',
  adminDiagEnvVerdictDescription:
    'Aquilo a que as linhas de presença acima se resumem, para que os dois estados que exigem ação não fiquem para o leitor descobrir em seis grupos.',
  adminDiagEnvAbsentTitle: 'Há variáveis que esta topologia lê e que não estão definidas',
  adminDiagEnvAbsentDetail:
    'Cada uma é lida no ramo que esta implementação realmente segue, pelo que cada uma é uma lacuna real e não uma opção não usada. As linhas acima nomeiam-nas e dizem o que as lê.',
  adminDiagEnvAbsentObserved: 'a ausência de um valor não vazio nestas variáveis',
  adminDiagEnvAbsentClaim: 'qual subsistema falha primeiro em consequência',
  adminDiagEnvInertTitle: 'Há variáveis definidas que esta topologia nunca lê',
  adminDiagEnvInertDetail:
    'Configuração morta, e vale a pena nomeá-la por uma razão: é por isso que uma implementação pode parecer bem configurada e comportar-se como se não estivesse — o interruptor que decide se o ramo corre é uma variável diferente da que foi definida. Por si só NÃO prejudica nada, razão pela qual é comunicada como aviso e não como degradação. Quando não ser lida importa realmente, a variável que esta topologia LÊ não está definida, e isso é comunicado separadamente como REQUIRED_CONFIG_ABSENT a partir das mesmas linhas de presença — leia as duas em conjunto: esta constatação sozinha é desarrumação, o par é um erro de configuração.',
  adminDiagEnvRemedyAbsentSummaryOne:
    'Uma variável que esta topologia lê não está definida: {{keys}}. Basta reiniciar — não é preciso recompilar.',
  adminDiagEnvRemedyAbsentSummaryMany:
    'Variáveis que esta topologia lê e que não estão definidas ({{count}}): {{keys}}. Basta reiniciar — não é preciso recompilar.',
  adminDiagEnvRemedyAbsentStepSet:
    'Defina cada variável indicada acima. Cada linha dos blocos de configuração tem a sua própria nota a dizer que ramo do arranque a lê NESTA topologia.',
  adminDiagEnvRemedyAbsentStepWhere:
    'Defina-as onde esta implementação realmente as lê. Na pilha compose incluída é o .env que o compose encaminha, não diretamente o ambiente do contentor.',
  adminDiagEnvRemedyAbsentStepRestart:
    'Reinicie o contentor e volte a ler este painel. Um valor que chega depois do arranque não é lido: várias condições neste ecrã distinguem "definida agora" de "definida quando o contentor foi configurado".',
  adminDiagEnvRemedyAbsentBecauseTopology:
    'A implementação comunicou a sua topologia, e cada uma destas chaves é lida no ramo que esta topologia segue.',
  adminDiagEnvRemedyAbsentBecausePresence:
    'Só se conhece a presença. Uma variável que ESTÁ definida pode continuar errada, razão pela qual as linhas acima limitam uma leitura positiva em vez de a declarar saudável.',
  adminDiagEnvRemedyInertSummaryOne:
    'Uma variável está definida e nunca é lida nesta topologia: {{keys}}. Nada fica avariado por isso, e é por isso que uma configuração aparentemente correta pode não ter efeito.',
  adminDiagEnvRemedyInertSummaryMany:
    'Variáveis definidas e nunca lidas nesta topologia ({{count}}): {{keys}}. Nada fica avariado por isso, e é por isso que uma configuração aparentemente correta pode não ter efeito.',
  adminDiagEnvRemedyInertStepRead:
    'Leia cada linha acima. A nota diz que interruptor decide se esse ramo corre, e é esse interruptor que deve mudar se a variável devia estar a fazer alguma coisa.',
  adminDiagEnvRemedyInertStepDont:
    'Não volte a definir estas variáveis, nem com mais cuidado. São lidas por um ramo que esta implementação não segue, pelo que um valor diferente não muda nada.',
  adminDiagEnvRemedyInertStepRemove:
    'Remova-as ou deixe-as. São inertes de qualquer forma; o único custo é parecerem configuradas.',
  adminDiagEnvRemedyInertBecauseExpensive:
    'É a falha mais cara nesta área: uma variável definida, visível em todos os ficheiros compose e no printenv, e lida por ninguém. Foi assim que SYNCING_SERVER_GRPC_URL esteve configurado numa implementação cuja via em tempo real esteve desligada durante dias.',
  adminDiagEnvRemedyInertBecauseTopology:
    'O juízo é feito com base na topologia que este servidor comunicou, não numa presumida. Sem uma topologia comunicada, nenhuma linha é marcada como inerte.',
}

export default adminDiagnosticsEnvironment
