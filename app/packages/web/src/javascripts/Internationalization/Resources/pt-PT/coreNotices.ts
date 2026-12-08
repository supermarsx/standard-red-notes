import type coreNoticesEn from '../en/coreNotices'

const coreNotices: Record<keyof typeof coreNoticesEn, string> = {
  purchaseFlowLoadFailed: 'Não foi possível abrir a página de compra. Tente novamente.',
  purchaseIapFailed: 'A compra foi cancelada ou falhou. Tente novamente.',
  purchaseConfirmFailed: 'Ocorreu um erro ao confirmar a compra. Contacte o administrador.',
  purchaseSuccessTitle: 'Compra concluída com êxito!',
  purchaseSuccessMessage:
    'Aguarde alguns minutos até os benefícios da subscrição ficarem ativos. Verá um alerta de confirmação na aplicação quando a subscrição estiver pronta.',
  folderPasscodeRequired:
    'Configure o código de acesso da aplicação neste dispositivo nas definições de Segurança para abrir esta pasta.',
  localOnlyAlreadySynced:
    'Só é possível manter as notas apenas neste dispositivo enquanto nenhuma nota desta etiqueta ou pasta tiver sido sincronizada. Pausar a sincronização não remove as cópias que já existem no servidor.',
  achievementTrophy_bronze: 'Troféu de conquista de bronze',
  achievementTrophy_silver: 'Troféu de conquista de prata',
  achievementTrophy_gold: 'Troféu de conquista de ouro',
  achievementTrophy_epic: 'Troféu de conquista épico',
  diaryPromptTitle: 'Hora de escrever no diário',
  diaryPromptBody: 'Reserve um momento para escrever a entrada de hoje no diário.',
  diaryPromptAction: 'Escrever a entrada de hoje',
  staticDemoScratchpadTitle: 'Rascunho',
  staticDemoScratchpadText: 'Uma pequena ideia para experimentar hoje:',
  staticDemoWelcomeTitle: 'Boas-vindas ao Standard Red Notes',
  staticDemoWelcomeHeading: 'O seu navegador é o seu espaço de trabalho',
  staticDemoWelcomeIntro:
    'Edite esta nota, crie outra com o botão + ou utilize a pesquisa para encontrar uma frase. As alterações ficam guardadas neste navegador e mantêm-se depois de recarregar a página.',
  staticDemoEditorHeading: 'Experimente o editor Red Note',
  staticDemoEditorIntro:
    'Selecione algumas palavras e altere a formatação. Numa nova linha, escreva / para inserir uma lista de verificação, uma tabela ou um título.',
  staticDemoScratchpadHint:
    'O Rascunho é uma nota de texto simples. Abra-o a partir da lista de notas para experimentar os dois editores.',
}

export default coreNotices
