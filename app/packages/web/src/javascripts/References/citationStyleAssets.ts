import apa from './csl/apa.csl'
import apa6thEdition from './csl/apa-6th-edition.csl'
import apaAnnotatedBibliography from './csl/apa-annotated-bibliography.csl'
import modernLanguageAssociation from './csl/modern-language-association.csl'
import modernLanguageAssociationAnnotatedBibliography from './csl/modern-language-association-annotated-bibliography.csl'
import chicagoAuthorDate from './csl/chicago-author-date.csl'
import chicagoNotesBibliography from './csl/chicago-notes-bibliography.csl'
import chicagoNotesBibliographyAnnotated from './csl/chicago-notes-bibliography-annotated.csl'
import harvardCiteThemRight from './csl/harvard-cite-them-right.csl'
import mhraNotes from './csl/mhra-notes.csl'
import mhraAuthorDate from './csl/mhra-author-date.csl'
import ieee from './csl/ieee.csl'
import elsevierVancouver from './csl/elsevier-vancouver.csl'
import bibliothequeUniversitaireDeMedecineVancouver from './csl/bibliotheque-universitaire-de-medecine-vancouver.csl'
import americanMedicalAssociation from './csl/american-medical-association.csl'
import americanChemicalSociety from './csl/american-chemical-society.csl'
import nature from './csl/nature.csl'
import cseCitationName from './csl/cse-citation-name.csl'
import cseCitationSequence from './csl/cse-citation-sequence.csl'
import cseNameYear from './csl/cse-name-year.csl'
import oscola from './csl/oscola.csl'
import iso690AuthorDateEn from './csl/iso690-author-date-en.csl'
import iso690NumericEn from './csl/iso690-numeric-en.csl'
import associacaoBrasileiraDeNormasTecnicas from './csl/associacao-brasileira-de-normas-tecnicas.csl'
import associacaoBrasileiraDeNormasTecnicasNumerico from './csl/associacao-brasileira-de-normas-tecnicas-numerico.csl'
import localeEnUS from './csl/locales-en-US.xml'
import localeEnGB from './csl/locales-en-GB.xml'
import localePtPT from './csl/locales-pt-PT.xml'
import localePtBR from './csl/locales-pt-BR.xml'
import localeEsES from './csl/locales-es-ES.xml'
import localeFrFR from './csl/locales-fr-FR.xml'
import localeDeDE from './csl/locales-de-DE.xml'
import localeItIT from './csl/locales-it-IT.xml'
import localeNlNL from './csl/locales-nl-NL.xml'
import localePlPL from './csl/locales-pl-PL.xml'
import localeRuRU from './csl/locales-ru-RU.xml'
import localeUkUA from './csl/locales-uk-UA.xml'
import localeTrTR from './csl/locales-tr-TR.xml'
import localeJaJP from './csl/locales-ja-JP.xml'
import localeKoKR from './csl/locales-ko-KR.xml'
import localeZhCN from './csl/locales-zh-CN.xml'
import localeAr from './csl/locales-ar.xml'
import type { CitationStyleId } from './citationStyles'

export const styles: Record<CitationStyleId, string> = {
  apa: apa,
  'apa-6th-edition': apa6thEdition,
  'apa-annotated-bibliography': apaAnnotatedBibliography,
  'modern-language-association': modernLanguageAssociation,
  'modern-language-association-annotated-bibliography': modernLanguageAssociationAnnotatedBibliography,
  'chicago-author-date': chicagoAuthorDate,
  'chicago-notes-bibliography': chicagoNotesBibliography,
  'chicago-notes-bibliography-annotated': chicagoNotesBibliographyAnnotated,
  'harvard-cite-them-right': harvardCiteThemRight,
  'mhra-notes': mhraNotes,
  'mhra-author-date': mhraAuthorDate,
  ieee: ieee,
  'elsevier-vancouver': elsevierVancouver,
  'bibliotheque-universitaire-de-medecine-vancouver': bibliothequeUniversitaireDeMedecineVancouver,
  'american-medical-association': americanMedicalAssociation,
  'american-chemical-society': americanChemicalSociety,
  nature: nature,
  'cse-citation-name': cseCitationName,
  'cse-citation-sequence': cseCitationSequence,
  'cse-name-year': cseNameYear,
  oscola: oscola,
  'iso690-author-date-en': iso690AuthorDateEn,
  'iso690-numeric-en': iso690NumericEn,
  'associacao-brasileira-de-normas-tecnicas': associacaoBrasileiraDeNormasTecnicas,
  'associacao-brasileira-de-normas-tecnicas-numerico': associacaoBrasileiraDeNormasTecnicasNumerico,
}

export const locales: Record<string, string> = {
  'en-US': localeEnUS,
  'en-GB': localeEnGB,
  'pt-PT': localePtPT,
  'pt-BR': localePtBR,
  'es-ES': localeEsES,
  'fr-FR': localeFrFR,
  'de-DE': localeDeDE,
  'it-IT': localeItIT,
  'nl-NL': localeNlNL,
  'pl-PL': localePlPL,
  'ru-RU': localeRuRU,
  'uk-UA': localeUkUA,
  'tr-TR': localeTrTR,
  'ja-JP': localeJaJP,
  'ko-KR': localeKoKR,
  'zh-CN': localeZhCN,
  ar: localeAr,
}
