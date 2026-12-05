export default {
  adminIntegrationLoading: 'A carregar as definições de integração…',
  adminIntegrationUnavailable:
    'As definições de integração (OCR e fluxos de trabalho) ficam disponíveis quando o servidor disponibilizar definições editáveis.',
  adminIntegrationOcrTitle: 'OCR (extração de texto)',
  adminIntegrationOcrOverview:
    'O <server>OCR no servidor</server> envia imagens desencriptadas das páginas do PDF para este servidor para reconhecimento. Tal como com o assistente de IA, essas imagens <boundary>saem da encriptação de ponta a ponta</boundary>. O OCR no servidor vem desativado e exige autorização para cada utilizador no separador Utilizadores. O <browser>OCR no navegador</browser> é executado inteiramente no dispositivo. As alterações do servidor aplicam-se de imediato. As do navegador aplicam-se ao carregar novamente a página.',
  adminIntegrationServerHelp:
    'Controla <endpoint/> (<flag/>). Ative também o OCR no servidor para cada utilizador no separador Utilizadores.',
  adminIntegrationServerLanguage: 'Idioma predefinido do OCR no servidor',
  adminIntegrationLanguageHelp:
    'Código de idioma do Tesseract usado se o pedido não indicar um, por exemplo, <single/> ou <multiple/>. Guarde o campo vazio para remover a substituição.',
  adminIntegrationMaxPages: 'Máximo de páginas por pedido',
  adminIntegrationMaxBytes: 'Máximo de bytes de imagem por página',
  adminIntegrationBrowser: 'OCR no navegador (no dispositivo)',
  adminIntegrationBrowserHelp:
    'Disponibiliza a ação «{{action}}» no navegador (<flag/>). Nenhum dado sai do dispositivo. Aplica-se ao carregar novamente a página.',
  adminIntegrationBrowserLanguage: 'Idioma predefinido do OCR no navegador',
  adminIntegrationWorkflowsTitle: 'Fluxos de trabalho (serviço n8n externo)',
  adminIntegrationWorkflowsOverview:
    'O Standard Red Notes publica uma ligação. O n8n é executado num nome de anfitrião separado e gere a autenticação, as autorizações, o isolamento de projetos e as credenciais. Ativar esta opção não cria uma conta n8n nem concede acesso ao n8n.',
  adminIntegrationWorkflowsEnabled: 'Fluxos de trabalho ativos',
  adminIntegrationWorkflowsHelp:
    'Controla a visibilidade da ligação (<flag/>). Ative-a também para cada utilizador no separador Utilizadores. O n8n gere as suas próprias permissões.',
  adminIntegrationPublicUrl: 'URL público do n8n',
  adminIntegrationPublicUrlHelp:
    'Configure <workflowsUrl/> com um nome de anfitrião HTTPS separado, com início de sessão e TLS próprios do n8n. Use um nome diferente do da aplicação e da API, mesmo que as portas sejam diferentes. Se <cookies/> abranger subdomínios, escolha um nome fora do âmbito desse cookie. O HTTP explícito em loopback destina-se apenas ao desenvolvimento. <publicUrl/> também deve identificar esta instalação do Standard Red Notes. Guarde o campo vazio para remover a substituição.',
  adminIntegrationLegacyTitle: 'Detetada configuração antiga de proxy',
  adminIntegrationLegacyHelp:
    'Por compatibilidade, o servidor carregou as definições antigas de <legacyUrl/>, do caminho do editor ou do cookie do editor e ignora-as. Guardar o URL público elimina os valores guardados. Remova as variáveis de ambiente obsoletas <n8nUrl/>, <basePath/>, <tokenTtl/> e <dataPath/>.',
  adminIntegrationCredentialsTitle: 'Permissões das credenciais',
  adminIntegrationCredentialsHelp:
    'Os fluxos de trabalho do n8n podem ler ou alterar tudo o que as credenciais guardadas permitirem. Utilize uma credencial MCP separada e revogável, com apenas as permissões necessárias. Mantenha-a fora de URLs, código dos fluxos, expressões e registos.',
  adminIntegrationMaxPagesError: 'O máximo de páginas tem de ser um número inteiro.',
  adminIntegrationMaxBytesError: 'O tamanho máximo da imagem tem de ser um número inteiro de bytes.',
  adminIntegrationPublicUrlError:
    'Use um nome de anfitrião HTTPS distinto sem credenciais, parâmetros de consulta ou fragmento. O HTTP só é permitido num nome de anfitrião de loopback explícito e diferente para desenvolvimento.',
  adminIntegrationWorkflowService: 'Fluxos de trabalho (n8n)',
}
