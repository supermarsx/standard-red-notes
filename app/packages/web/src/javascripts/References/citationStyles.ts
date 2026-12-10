type CitationStyleVariant =
  | 'annotated'
  | 'authorDate'
  | 'notesBibliography'
  | 'notes'
  | 'citationSequence'
  | 'citationName'
  | 'nameYear'
  | 'numeric'

function style<Id extends string>(id: Id, name: string, edition?: number, variant?: CitationStyleVariant) {
  return { id, name, edition, variant }
}

export const citationStyles = [
  style('apa', 'APA', 7),
  style('apa-6th-edition', 'APA', 6),
  style('apa-annotated-bibliography', 'APA', 7, 'annotated'),
  style('modern-language-association', 'MLA', 9),
  style('modern-language-association-annotated-bibliography', 'MLA', 9, 'annotated'),
  style('chicago-author-date', 'Chicago', 18, 'authorDate'),
  style('chicago-notes-bibliography', 'Chicago', 18, 'notesBibliography'),
  style('chicago-notes-bibliography-annotated', 'Chicago', 18, 'annotated'),
  style('harvard-cite-them-right', 'Harvard · Cite Them Right', 12),
  style('mhra-notes', 'MHRA', 4, 'notes'),
  style('mhra-author-date', 'MHRA', 4, 'authorDate'),
  style('ieee', 'IEEE'),
  style('elsevier-vancouver', 'Vancouver', undefined, 'citationSequence'),
  style('bibliotheque-universitaire-de-medecine-vancouver', 'NLM/Vancouver · Université de Montréal'),
  style('american-medical-association', 'AMA', 11),
  style('american-chemical-society', 'ACS'),
  style('nature', 'Nature'),
  style('cse-citation-name', 'CSE', 9, 'citationName'),
  style('cse-citation-sequence', 'CSE', 9, 'citationSequence'),
  style('cse-name-year', 'CSE', 9, 'nameYear'),
  style('oscola', 'OSCOLA', 4),
  style('iso690-author-date-en', 'ISO 690', undefined, 'authorDate'),
  style('iso690-numeric-en', 'ISO 690', undefined, 'numeric'),
  style('associacao-brasileira-de-normas-tecnicas', 'ABNT', undefined, 'authorDate'),
  style('associacao-brasileira-de-normas-tecnicas-numerico', 'ABNT', undefined, 'numeric'),
] as const

export type CitationStyleId = (typeof citationStyles)[number]['id']
export const defaultCitationStyle: CitationStyleId = 'apa'
