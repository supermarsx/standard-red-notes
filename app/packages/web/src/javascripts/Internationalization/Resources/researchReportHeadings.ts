type ResearchReportHeadings = {
  assistantRetrievedWebSources: string
  assistantResearchReportSelectedSources: string
  assistantResearchReportBreakdown: string
}

function headings(web: string, context: string, breakdown: string): ResearchReportHeadings {
  return {
    assistantRetrievedWebSources: web,
    assistantResearchReportSelectedSources: context,
    assistantResearchReportBreakdown: breakdown,
  }
}

export const englishResearchReportHeadings = headings(
  'Retrieved web sources',
  'Selected context sources',
  'Research breakdown',
)

/** Source headings are also read from saved reports, which can be in any supported language. */
export const researchReportHeadings: Readonly<Record<string, ResearchReportHeadings>> = {
  'en-US': englishResearchReportHeadings,
  'en-GB': englishResearchReportHeadings,
  'pt-PT': headings('Fontes da Web consultadas', 'Fontes do contexto selecionado', 'Resumo da pesquisa'),
  'pt-BR': headings('Fontes da web consultadas', 'Fontes do contexto selecionado', 'Resumo da pesquisa'),
  es: headings('Fuentes web consultadas', 'Fuentes del contexto seleccionado', 'Resumen de la investigación'),
  fr: headings('Sources Web consultées', 'Sources du contexte sélectionné', 'Bilan de la recherche'),
  de: headings('Abgerufene Webquellen', 'Quellen des ausgewählten Kontexts', 'Rechercheübersicht'),
  it: headings('Fonti web consultate', 'Fonti del contesto selezionato', 'Riepilogo della ricerca'),
  nl: headings('Geraadpleegde webbronnen', 'Bronnen uit de geselecteerde context', 'Onderzoeksoverzicht'),
  pl: headings('Sprawdzone źródła internetowe', 'Źródła wybranego kontekstu', 'Podsumowanie badania'),
  ru: headings('Просмотренные веб-источники', 'Источники выбранного контекста', 'Сводка исследования'),
  uk: headings('Переглянуті вебджерела', 'Джерела вибраного контексту', 'Підсумок дослідження'),
  tr: headings('İncelenen web kaynakları', 'Seçilen bağlamın kaynakları', 'Araştırma özeti'),
  ja: headings('取得したウェブ情報源', '選択したコンテキストの出典', 'リサーチの内訳'),
  ko: headings('가져온 웹 출처', '선택한 컨텍스트의 출처', '조사 내역'),
  'zh-CN': headings('已检索的网页来源', '所选上下文的来源', '研究概况'),
  ar: headings('مصادر الويب التي تمت مراجعتها', 'مصادر السياق المحدد', 'ملخص البحث'),
}
