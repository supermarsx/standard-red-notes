export default {
  adminSecurityIntro:
    'Consulte o estado de segurança desta instância e os controlos de proteção contra abusos nos separadores. A Visão geral é apenas de leitura e dá acesso aos locais onde pode alterar cada definição.',
  adminSecurityOverviewHelp:
    'Este resumo reúne as definições de segurança desta instância dispersas pelos separadores de administração. É apenas de leitura. As ligações abrem os controlos correspondentes.',
  adminSecurityAdminAccessHelp:
    'O acesso de administrador depende da função persistente <role/>. Após o registo, atribua-a localmente com <command/>. Faça a gestão direta ou através de um grupo no separador Grupos e funções. A função é validada pelo servidor em cada ação de administração. A sua revogação entra em vigor na atualização seguinte da sessão.',
  adminSecurityEventsHelp:
    'Eventos de segurança recentes do registo de auditoria, incluindo tentativas falhadas: inícios de sessão e sessões, alterações de definições sensíveis (credenciais, 2FA e acesso a funcionalidades administrativas) e atribuição de privilégios (funções, grupos, convites e aprovações). Os mais recentes aparecem primeiro. Consulte o histórico completo no separador Registos.',
  adminSecurityTwoFactorHelp:
    'Cada utilizador opta pela 2FA, que o servidor de autenticação exige no início de sessão. Não existe um interruptor global nesta instância. Um administrador pode repor a 2FA de um utilizador bloqueado no separador Utilizadores. Verifique o pedido por outro canal antes de apagar o segredo do autenticador. As reposições ficam no registo de auditoria.',
  adminSecurityPrivacyHelp:
    'Estes controlos, definidos no ambiente do servidor, determinam se as notas podem sair da proteção da encriptação de ponta a ponta para processamento no servidor. Consulte os valores aqui e altere-os no separador indicado.',
  adminSecurityOcrHelp:
    'Quando ativo, o servidor desencripta imagens para extrair texto. As imagens saem da proteção de ponta a ponta. Desative para preservar a privacidade. (Separador Servidor)',
  adminSecurityWorkflowsHelp:
    'Quando ativo, os utilizadores autorizados podem encontrar a ligação externa do n8n. Não são enviados dados de notas nem é concedido acesso ao n8n. As credenciais próprias de cada fluxo determinam os dados a que este pode aceder. (Separador Servidor)',
  adminSecurityAiHelp:
    'Quando configurado, as instruções e o conteúdo selecionado são enviados ao fornecedor de IA. Faça a gestão no separador IA.',
  adminSecurityAiConfiguredHelp:
    'Configurados ({{providers}}). As instruções e o conteúdo enviados à IA são recebidos pelo fornecedor. Faça a gestão no separador IA.',
  adminSecuritySessionsHelp:
    'O servidor de autenticação emite tokens de acesso e renovação para as sessões. A validade dos tokens é fixa na configuração do servidor. Quando comunicado, o estado da cache de sessões e tokens (Redis) aparece abaixo.',
  adminSecurityEnvironmentHelp:
    'Para alterar estas definições, edite o ambiente do servidor e volte a implementá-lo: <registrationFlag/> (bloqueio total de registos), validade dos tokens e os controlos principais de OCR, fluxos de trabalho e IA. Aqui só pode consultar os valores em vigor. As funções administrativas são mantidas no servidor e geridas em separado.',
  adminSecurityTrafficHelp:
    'Limites por IP para autenticação sem sessão (início de sessão, registo, ligação de acesso e recuperação), listas de IP geridas por administradores e contadores em tempo real. Os limites podem ser alterados em funcionamento. Se o Redis falhar, o acesso <em>continua permitido</em>, pois os limites e a lista de bloqueios dependem da cache.',
  adminSecurityNoRedisTraffic:
    'Esta instalação não tem cache Redis. Os limites de pedidos, as listas de IP e a telemetria estão inativos.',
  adminSecurityWebsocketLimitsHelp:
    'Taxa de mensagens JSON, capacidade de pico e limite de fila por socket. O tráfego normal avança de imediato. O excedente é registado como THROTTLED, em separado dos IP bloqueados. As transferências de ficheiros binários têm limites próprios.',
  adminSecurityWebsocketCapacityHelp:
    '1 MiB = 1 048 576 bytes. A capacidade de pico absorve aumentos breves e é reposta aos poucos. Os limites das filas aplicam-se às mensagens pendentes, sem afetar as notas guardadas.',
  adminSecurityWebsocketUnavailableHelp:
    'O servidor não comunicou as definições de tráfego WebSocket. Atualize o servidor e volte a carregar os dados.',
  adminSecurityBlockListHelp:
    'O servidor rejeita um IP bloqueado (403) antes de aplicar limites de pedidos. Aceita um IP, um CIDR IPv4 (a.b.c.d/24) ou um endereço IPv6 literal.',
  adminSecurityAllowListHelp:
    'Os IP permitidos ignoram os limites de pedidos. A lista de permissões tem prioridade sobre a de bloqueios, evitando que fique sem acesso.',
  adminSecurityAccountLockoutHelp:
    'Contas limitadas após falhas de início de sessão e comandos equivalentes na linha de comandos do contentor.',
  adminSecurityLockedAccountsHelp:
    'Contas atualmente limitadas por falhas de início de sessão. Desbloquear repõe os contadores de tentativas para permitir outro início de sessão. O identificador é o ID de utilizador ou endereço de correio eletrónico usado nas tentativas.',
  adminSecurityCliHelp:
    'Os mesmos níveis, listas de IP e bloqueios podem ser consultados e geridos na linha de comandos do contentor: <limitsCommand/>, <listCommand/>, <blockCommand/>.',
  adminSecurityIpExample: 'Por exemplo, {{example}}',
  adminSecurityIpExamples: 'Por exemplo, {{host}} ou {{range}}',
}
