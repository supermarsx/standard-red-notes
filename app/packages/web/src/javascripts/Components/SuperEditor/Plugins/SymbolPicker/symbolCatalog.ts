/**
 * Standard Red Notes: static, curated catalog of special characters for the
 * Insert -> Symbol picker. Shared by the grid and search without React or Lexical.
 *
 * Each symbol's `name` doubles as the button aria-label/title AND a search
 * target; optional `keywords` widen the match. Catalog names and keywords support
 * English searches alongside localized names. Category names are stable
 * ids as well as English captions: the dialog translates the caption through
 * `editor:symbolCategory_<lower-cased name>`.
 *
 * `filterSymbols` mirrors `filterBlockCatalog`/`groupBlockCatalogByCategory` in
 * blockCatalog.ts: filter by name/keywords/char, then drop empty categories.
 */

import { createSearchNormalizer } from '@/Utils/normalizeSearchText'

/** A single insertable character with searchable metadata. */
export type SymbolEntry = {
  /** The literal character inserted at the caret. */
  char: string
  /** English name used for search and as the fallback label. */
  name: string
  /** Extra search terms beyond the name. */
  keywords?: string[]
  /** Translation key for the visible and accessible label. */
  labelKey?: string
}

/** A named group of symbols shown as one captioned section in the grid. */
export type SymbolCategory = {
  name: string
  symbols: SymbolEntry[]
}

const s = (char: string, name: string, keywords?: string[], labelKey?: string): SymbolEntry => ({
  char,
  name,
  keywords,
  labelKey,
})

/**
 * The curated catalog. Order within a category IS the display order; category
 * order is the section order in the grid. ~250 symbols across eight groups.
 */
export const SYMBOL_CATALOG: SymbolCategory[] = [
  {
    name: 'Common',
    symbols: [
      s('©', 'Copyright', ['copyright', 'c'], 'symbolCopyright'),
      s('®', 'Registered trademark', ['registered', 'trademark', 'r'], 'symbolRegisteredTrademark'),
      s('™', 'Trademark', ['trademark', 'tm'], 'symbolTrademark'),
      s('°', 'Degree', ['degree', 'temperature'], 'symbolDegree'),
      s('§', 'Section sign', ['section', 'paragraph'], 'symbolSectionSign'),
      s('¶', 'Pilcrow', ['paragraph', 'pilcrow'], 'symbolPilcrow'),
      s('†', 'Dagger', ['dagger', 'footnote'], 'symbolDagger'),
      s('‡', 'Double dagger', ['dagger', 'footnote'], 'symbolDoubleDagger'),
      s('•', 'Bullet', ['bullet', 'dot', 'list'], 'symbolBullet'),
      s('…', 'Ellipsis', ['ellipsis', 'dots'], 'symbolEllipsis'),
      s('‰', 'Per mille', ['per mille', 'permille', 'percent'], 'symbolPerMille'),
      s('′', 'Prime', ['prime', 'minutes', 'feet'], 'symbolPrime'),
      s('″', 'Double prime', ['prime', 'seconds', 'inches'], 'symbolDoublePrime'),
      s('±', 'Plus-minus', ['plus minus', 'plusminus'], 'symbolPlusMinus'),
      s('×', 'Multiplication', ['times', 'multiply', 'x'], 'symbolMultiplication'),
      s('÷', 'Division', ['divide', 'division'], 'symbolDivision'),
      s('≈', 'Approximately equal', ['approximately', 'approx'], 'symbolApproximatelyEqual'),
      s('≠', 'Not equal', ['not equal', 'inequal'], 'symbolNotEqual'),
      s('≤', 'Less than or equal', ['less than or equal'], 'symbolLessOrEqual'),
      s('≥', 'Greater than or equal', ['greater than or equal'], 'symbolGreaterOrEqual'),
      s('—', 'Em dash', ['em dash', 'emdash', 'dash'], 'symbolEmDash'),
      s('–', 'En dash', ['en dash', 'endash', 'dash'], 'symbolEnDash'),
      s('“', 'Left double quote', ['quote', 'curly', 'smart'], 'symbolLeftDoubleQuote'),
      s('”', 'Right double quote', ['quote', 'curly', 'smart'], 'symbolRightDoubleQuote'),
      s('‘', 'Left single quote', ['quote', 'apostrophe', 'curly'], 'symbolLeftSingleQuote'),
      s('’', 'Right single quote', ['quote', 'apostrophe', 'curly'], 'symbolRightSingleQuote'),
      s('«', 'Left guillemet', ['quote', 'angle', 'guillemet'], 'symbolLeftGuillemet'),
      s('»', 'Right guillemet', ['quote', 'angle', 'guillemet'], 'symbolRightGuillemet'),
      s('¡', 'Inverted exclamation', ['exclamation', 'spanish'], 'symbolInvertedExclamation'),
      s('¿', 'Inverted question', ['question', 'spanish'], 'symbolInvertedQuestion'),
    ],
  },
  {
    name: 'Arrows',
    symbols: [
      s('←', 'Leftwards arrow', ['arrow', 'left', 'west'], 'symbolArrowLeft'),
      s('→', 'Rightwards arrow', ['arrow', 'right', 'east'], 'symbolArrowRight'),
      s('↑', 'Upwards arrow', ['arrow', 'up', 'north'], 'symbolArrowUp'),
      s('↓', 'Downwards arrow', ['arrow', 'down', 'south'], 'symbolArrowDown'),
      s('↔', 'Left-right arrow', ['arrow', 'horizontal'], 'symbolArrowLeftRight'),
      s('↕', 'Up-down arrow', ['arrow', 'vertical'], 'symbolArrowUpDown'),
      s('↖', 'North-west arrow', ['arrow', 'diagonal', 'upleft'], 'symbolArrowUpperLeft'),
      s('↗', 'North-east arrow', ['arrow', 'diagonal', 'upright'], 'symbolArrowUpperRight'),
      s('↘', 'South-east arrow', ['arrow', 'diagonal', 'downright'], 'symbolArrowLowerRight'),
      s('↙', 'South-west arrow', ['arrow', 'diagonal', 'downleft'], 'symbolArrowLowerLeft'),
      s('↩', 'Leftwards hook arrow', ['arrow', 'return', 'hook'], 'symbolArrowHookLeft'),
      s('↪', 'Rightwards hook arrow', ['arrow', 'forward', 'hook'], 'symbolArrowHookRight'),
      s('⇐', 'Leftwards double arrow', ['arrow', 'double', 'implies'], 'symbolArrowDoubleLeft'),
      s('⇒', 'Rightwards double arrow', ['arrow', 'double', 'implies'], 'symbolArrowDoubleRight'),
      s('⇔', 'Left-right double arrow', ['arrow', 'double', 'iff', 'equivalent'], 'symbolArrowDoubleLeftRight'),
      s('⇑', 'Upwards double arrow', ['arrow', 'double', 'up'], 'symbolArrowDoubleUp'),
      s('⇓', 'Downwards double arrow', ['arrow', 'double', 'down'], 'symbolArrowDoubleDown'),
      s('⤴', 'Arrow curving up', ['arrow', 'curve', 'up'], 'symbolArrowCurvingUp'),
      s('⤵', 'Arrow curving down', ['arrow', 'curve', 'down'], 'symbolArrowCurvingDown'),
      s('➜', 'Heavy arrow', ['arrow', 'heavy', 'bold'], 'symbolArrowHeavy'),
      s('⟶', 'Long rightwards arrow', ['arrow', 'long', 'right'], 'symbolArrowLongRight'),
      s('⟵', 'Long leftwards arrow', ['arrow', 'long', 'left'], 'symbolArrowLongLeft'),
    ],
  },
  {
    name: 'Math',
    symbols: [
      s('∞', 'Infinity', ['infinity', 'infinite'], 'symbolMathInfinity'),
      s('∑', 'Summation', ['sum', 'sigma', 'total'], 'symbolMathSummation'),
      s('∏', 'Product', ['product', 'pi'], 'symbolMathProduct'),
      s('∫', 'Integral', ['integral', 'calculus'], 'symbolMathIntegral'),
      s('∮', 'Contour integral', ['integral', 'contour'], 'symbolMathContourIntegral'),
      s('√', 'Square root', ['root', 'radical', 'sqrt'], 'symbolMathSquareRoot'),
      s('∛', 'Cube root', ['root', 'cube'], 'symbolMathCubeRoot'),
      s('∂', 'Partial derivative', ['partial', 'derivative'], 'symbolMathPartialDerivative'),
      s('∇', 'Nabla', ['nabla', 'del', 'gradient'], 'symbolMathNabla'),
      s('∆', 'Increment', ['delta', 'increment', 'change'], 'symbolMathIncrement'),
      s('∈', 'Element of', ['element', 'member', 'in'], 'symbolMathElementOf'),
      s('∉', 'Not an element of', ['not element', 'not member'], 'symbolMathNotElementOf'),
      s('⊂', 'Subset of', ['subset'], 'symbolMathSubset'),
      s('⊃', 'Superset of', ['superset'], 'symbolMathSuperset'),
      s('⊆', 'Subset or equal', ['subset', 'equal'], 'symbolMathSubsetOrEqual'),
      s('⊇', 'Superset or equal', ['superset', 'equal'], 'symbolMathSupersetOrEqual'),
      s('∪', 'Union', ['union', 'set'], 'symbolMathUnion'),
      s('∩', 'Intersection', ['intersection', 'set'], 'symbolMathIntersection'),
      s('∀', 'For all', ['for all', 'universal'], 'symbolMathForAll'),
      s('∃', 'There exists', ['exists', 'existential'], 'symbolMathExists'),
      s('∄', 'There does not exist', ['not exists'], 'symbolMathDoesNotExist'),
      s('∅', 'Empty set', ['empty', 'null set'], 'symbolMathEmptySet'),
      s('∧', 'Logical and', ['and', 'conjunction', 'wedge'], 'symbolMathLogicalAnd'),
      s('∨', 'Logical or', ['or', 'disjunction', 'vee'], 'symbolMathLogicalOr'),
      s('¬', 'Logical not', ['not', 'negation'], 'symbolMathLogicalNot'),
      s('⊕', 'Circled plus', ['xor', 'direct sum', 'oplus'], 'symbolMathCircledPlus'),
      s('⊗', 'Circled times', ['tensor', 'otimes'], 'symbolMathCircledTimes'),
      s('∝', 'Proportional to', ['proportional'], 'symbolMathProportional'),
      s('∴', 'Therefore', ['therefore'], 'symbolMathTherefore'),
      s('∵', 'Because', ['because'], 'symbolMathBecause'),
      s('≡', 'Identical to', ['identical', 'equivalent', 'congruent'], 'symbolMathIdentical'),
      s('≅', 'Approximately equal to', ['congruent', 'isomorphic'], 'symbolMathApproximatelyEqualTo'),
      s('∓', 'Minus-plus', ['minus plus'], 'symbolMathMinusPlus'),
      s('∙', 'Bullet operator', ['dot', 'multiply'], 'symbolMathBulletOperator'),
      s('⋅', 'Dot operator', ['dot', 'multiply'], 'symbolMathDotOperator'),
      s('π', 'Pi', ['pi', 'constant'], 'symbolMathPi'),
      s('µ', 'Micro sign', ['micro', 'mu'], 'symbolMathMicroSign'),
      s('ℝ', 'Real numbers', ['reals', 'real'], 'symbolMathRealNumbers'),
      s('ℤ', 'Integers', ['integers', 'integer'], 'symbolMathIntegers'),
      s('ℕ', 'Natural numbers', ['naturals', 'natural'], 'symbolMathNaturalNumbers'),
      s('ℚ', 'Rational numbers', ['rationals', 'rational'], 'symbolMathRationalNumbers'),
      s('ℂ', 'Complex numbers', ['complex'], 'symbolMathComplexNumbers'),
    ],
  },
  {
    name: 'Greek',
    symbols: [
      s('α', 'Alpha (lowercase)', ['alpha', 'greek'], 'symbolGreekLowerAlpha'),
      s('β', 'Beta (lowercase)', ['beta', 'greek'], 'symbolGreekLowerBeta'),
      s('γ', 'Gamma (lowercase)', ['gamma', 'greek'], 'symbolGreekLowerGamma'),
      s('δ', 'Delta (lowercase)', ['delta', 'greek'], 'symbolGreekLowerDelta'),
      s('ε', 'Epsilon (lowercase)', ['epsilon', 'greek'], 'symbolGreekLowerEpsilon'),
      s('ζ', 'Zeta (lowercase)', ['zeta', 'greek'], 'symbolGreekLowerZeta'),
      s('η', 'Eta (lowercase)', ['eta', 'greek'], 'symbolGreekLowerEta'),
      s('θ', 'Theta (lowercase)', ['theta', 'greek'], 'symbolGreekLowerTheta'),
      s('ι', 'Iota (lowercase)', ['iota', 'greek'], 'symbolGreekLowerIota'),
      s('κ', 'Kappa (lowercase)', ['kappa', 'greek'], 'symbolGreekLowerKappa'),
      s('λ', 'Lambda (lowercase)', ['lambda', 'greek'], 'symbolGreekLowerLambda'),
      s('μ', 'Mu (lowercase)', ['mu', 'greek'], 'symbolGreekLowerMu'),
      s('ν', 'Nu (lowercase)', ['nu', 'greek'], 'symbolGreekLowerNu'),
      s('ξ', 'Xi (lowercase)', ['xi', 'greek'], 'symbolGreekLowerXi'),
      s('ο', 'Omicron (lowercase)', ['omicron', 'greek'], 'symbolGreekLowerOmicron'),
      s('π', 'Pi (lowercase)', ['pi', 'greek'], 'symbolGreekLowerPi'),
      s('ρ', 'Rho (lowercase)', ['rho', 'greek'], 'symbolGreekLowerRho'),
      s('σ', 'Sigma (lowercase)', ['sigma', 'greek'], 'symbolGreekLowerSigma'),
      s('τ', 'Tau (lowercase)', ['tau', 'greek'], 'symbolGreekLowerTau'),
      s('υ', 'Upsilon (lowercase)', ['upsilon', 'greek'], 'symbolGreekLowerUpsilon'),
      s('φ', 'Phi (lowercase)', ['phi', 'greek'], 'symbolGreekLowerPhi'),
      s('χ', 'Chi (lowercase)', ['chi', 'greek'], 'symbolGreekLowerChi'),
      s('ψ', 'Psi (lowercase)', ['psi', 'greek'], 'symbolGreekLowerPsi'),
      s('ω', 'Omega (lowercase)', ['omega', 'greek'], 'symbolGreekLowerOmega'),
      s('Α', 'Alpha (uppercase)', ['alpha', 'greek'], 'symbolGreekUpperAlpha'),
      s('Β', 'Beta (uppercase)', ['beta', 'greek'], 'symbolGreekUpperBeta'),
      s('Γ', 'Gamma (uppercase)', ['gamma', 'greek'], 'symbolGreekUpperGamma'),
      s('Δ', 'Delta (uppercase)', ['delta', 'greek'], 'symbolGreekUpperDelta'),
      s('Θ', 'Theta (uppercase)', ['theta', 'greek'], 'symbolGreekUpperTheta'),
      s('Λ', 'Lambda (uppercase)', ['lambda', 'greek'], 'symbolGreekUpperLambda'),
      s('Ξ', 'Xi (uppercase)', ['xi', 'greek'], 'symbolGreekUpperXi'),
      s('Π', 'Pi (uppercase)', ['pi', 'greek'], 'symbolGreekUpperPi'),
      s('Σ', 'Sigma (uppercase)', ['sigma', 'greek'], 'symbolGreekUpperSigma'),
      s('Φ', 'Phi (uppercase)', ['phi', 'greek'], 'symbolGreekUpperPhi'),
      s('Ψ', 'Psi (uppercase)', ['psi', 'greek'], 'symbolGreekUpperPsi'),
      s('Ω', 'Omega (uppercase)', ['omega', 'greek', 'ohm'], 'symbolGreekUpperOmega'),
    ],
  },
  {
    name: 'Currency',
    symbols: [
      s('$', 'Dollar sign', ['dollar', 'usd', 'money'], 'symbolDollarSign'),
      s('€', 'Euro sign', ['euro', 'eur', 'money']),
      s('£', 'Pound sterling', ['pound', 'gbp', 'money']),
      s('¥', 'Yen sign', ['yen', 'yuan', 'jpy', 'cny', 'money'], 'symbolYenYuanSign'),
      s('¢', 'Cent sign', ['cent', 'money'], 'symbolCentSign'),
      s('₹', 'Indian rupee', ['rupee', 'inr', 'money']),
      s('₽', 'Russian ruble', ['ruble', 'rub', 'money']),
      s('₩', 'Won sign', ['won', 'krw', 'money']),
      s('₪', 'New shekel', ['shekel', 'ils', 'money']),
      s('₫', 'Dong sign', ['dong', 'vnd', 'money']),
      s('₴', 'Hryvnia', ['hryvnia', 'uah', 'money']),
      s('₦', 'Naira', ['naira', 'ngn', 'money']),
      s('₱', 'Peso sign', ['peso', 'php', 'money']),
      s('฿', 'Baht sign', ['baht', 'thb', 'money']),
      s('₡', 'Colon sign', ['colon', 'crc', 'money']),
      s('₵', 'Cedi sign', ['cedi', 'ghs', 'money']),
      s('₺', 'Turkish lira', ['lira', 'try', 'money']),
      s('₼', 'Manat sign', ['manat', 'azn', 'money']),
      s('₾', 'Lari sign', ['lari', 'gel', 'money']),
      s('¤', 'Currency sign', ['currency', 'money', 'generic'], 'symbolCurrencySign'),
    ],
  },
  {
    name: 'Punctuation',
    symbols: [
      s('—', 'Em dash', ['em dash', 'emdash'], 'symbolEmDash'),
      s('–', 'En dash', ['en dash', 'endash'], 'symbolEnDash'),
      s('…', 'Horizontal ellipsis', ['ellipsis', 'dots'], 'symbolEllipsis'),
      s('‘', 'Left single quotation', ['quote', 'single'], 'symbolLeftSingleQuote'),
      s('’', 'Right single quotation', ['quote', 'single', 'apostrophe'], 'symbolRightSingleQuote'),
      s('“', 'Left double quotation', ['quote', 'double'], 'symbolLeftDoubleQuote'),
      s('”', 'Right double quotation', ['quote', 'double'], 'symbolRightDoubleQuote'),
      s('«', 'Left-pointing guillemet', ['quote', 'guillemet'], 'symbolLeftGuillemet'),
      s('»', 'Right-pointing guillemet', ['quote', 'guillemet'], 'symbolRightGuillemet'),
      s('‹', 'Single left guillemet', ['quote', 'guillemet'], 'symbolSingleLeftGuillemet'),
      s('›', 'Single right guillemet', ['quote', 'guillemet'], 'symbolSingleRightGuillemet'),
      s('¡', 'Inverted exclamation mark', ['exclamation', 'spanish'], 'symbolInvertedExclamation'),
      s('¿', 'Inverted question mark', ['question', 'spanish'], 'symbolInvertedQuestion'),
      s('§', 'Section sign', ['section'], 'symbolSectionSign'),
      s('¶', 'Pilcrow sign', ['paragraph', 'pilcrow'], 'symbolPilcrow'),
      s('·', 'Middle dot', ['dot', 'interpunct'], 'symbolMiddleDot'),
      s('‽', 'Interrobang', ['interrobang', 'question', 'exclamation'], 'symbolInterrobang'),
      s('※', 'Reference mark', ['reference', 'note'], 'symbolReferenceMark'),
      s('⁂', 'Asterism', ['asterism', 'stars'], 'symbolAsterism'),
      s('‖', 'Double vertical line', ['double bar', 'norm'], 'symbolDoubleVerticalLine'),
      s('⁓', 'Swung dash', ['swung dash', 'tilde'], 'symbolSwungDash'),
      s('¦', 'Broken bar', ['broken bar', 'pipe'], 'symbolBrokenBar'),
    ],
  },
  {
    name: 'Shapes',
    symbols: [
      s('★', 'Black star', ['star', 'filled', 'favorite'], 'symbolBlackStar'),
      s('☆', 'White star', ['star', 'outline'], 'symbolWhiteStar'),
      s('✓', 'Check mark', ['check', 'tick', 'yes', 'done'], 'symbolCheckMark'),
      s('✔', 'Heavy check mark', ['check', 'tick', 'yes', 'done'], 'symbolHeavyCheckMark'),
      s('✗', 'Ballot X', ['cross', 'x', 'no'], 'symbolBallotX'),
      s('✘', 'Heavy ballot X', ['cross', 'x', 'no'], 'symbolHeavyBallotX'),
      s('☑', 'Checked box', ['checkbox', 'checked', 'ballot'], 'symbolCheckedBox'),
      s('☒', 'Crossed box', ['checkbox', 'crossed', 'ballot'], 'symbolCrossedBox'),
      s('♥', 'Heart', ['heart', 'love', 'suit'], 'symbolHeartSuit'),
      s('♦', 'Diamond', ['diamond', 'suit'], 'symbolDiamondSuit'),
      s('♣', 'Club', ['club', 'suit'], 'symbolClubSuit'),
      s('♠', 'Spade', ['spade', 'suit'], 'symbolSpadeSuit'),
      s('●', 'Black circle', ['circle', 'filled', 'dot'], 'symbolBlackCircle'),
      s('○', 'White circle', ['circle', 'outline'], 'symbolWhiteCircle'),
      s('◆', 'Black diamond', ['diamond', 'filled'], 'symbolBlackDiamond'),
      s('◇', 'White diamond', ['diamond', 'outline'], 'symbolWhiteDiamond'),
      s('■', 'Black square', ['square', 'filled'], 'symbolBlackSquare'),
      s('□', 'White square', ['square', 'outline'], 'symbolWhiteSquare'),
      s('▲', 'Black up triangle', ['triangle', 'up'], 'symbolBlackUpTriangle'),
      s('▼', 'Black down triangle', ['triangle', 'down'], 'symbolBlackDownTriangle'),
      s('►', 'Black right pointer', ['triangle', 'right', 'play'], 'symbolBlackRightPointer'),
      s('◄', 'Black left pointer', ['triangle', 'left'], 'symbolBlackLeftPointer'),
      s('☀', 'Sun', ['sun', 'weather', 'sunny'], 'symbolSun'),
      s('☁', 'Cloud', ['cloud', 'weather'], 'symbolCloud'),
      s('☂', 'Umbrella', ['umbrella', 'rain'], 'symbolUmbrella'),
      s('☯', 'Yin yang', ['yin yang', 'tao', 'balance'], 'symbolYinYang'),
      s('♻', 'Recycling', ['recycle', 'recycling'], 'symbolRecycling'),
      s('⚠', 'Warning', ['warning', 'caution', 'alert'], 'symbolWarning'),
      s('⚡', 'High voltage', ['lightning', 'bolt', 'power', 'energy'], 'symbolHighVoltage'),
      s('☎', 'Telephone', ['phone', 'telephone'], 'symbolTelephone'),
      s('✉', 'Envelope', ['envelope', 'mail', 'email'], 'symbolEnvelope'),
      s('✂', 'Scissors', ['scissors', 'cut'], 'symbolScissors'),
      s('✎', 'Pencil', ['pencil', 'edit', 'write'], 'symbolPencil'),
      s('✈', 'Airplane', ['airplane', 'plane', 'flight'], 'symbolAirplane'),
    ],
  },
  {
    name: 'Latin',
    symbols: [
      s('à', 'a grave', ['accent', 'grave', 'latin'], 'symbolAGrave'),
      s('á', 'a acute', ['accent', 'acute', 'latin'], 'symbolAAcute'),
      s('â', 'a circumflex', ['accent', 'circumflex', 'latin'], 'symbolACircumflex'),
      s('ä', 'a umlaut', ['accent', 'umlaut', 'diaeresis', 'latin'], 'symbolAUmlaut'),
      s('ã', 'a tilde', ['accent', 'tilde', 'latin'], 'symbolATilde'),
      s('å', 'a ring', ['accent', 'ring', 'latin'], 'symbolARing'),
      s('ç', 'c cedilla', ['accent', 'cedilla', 'latin'], 'symbolCCedilla'),
      s('è', 'e grave', ['accent', 'grave', 'latin'], 'symbolEGrave'),
      s('é', 'e acute', ['accent', 'acute', 'latin'], 'symbolEAcute'),
      s('ê', 'e circumflex', ['accent', 'circumflex', 'latin'], 'symbolECircumflex'),
      s('ë', 'e umlaut', ['accent', 'umlaut', 'latin'], 'symbolEUmlaut'),
      s('í', 'i acute', ['accent', 'acute', 'latin'], 'symbolIAcute'),
      s('î', 'i circumflex', ['accent', 'circumflex', 'latin'], 'symbolICircumflex'),
      s('ñ', 'n tilde', ['accent', 'tilde', 'spanish', 'latin'], 'symbolNTilde'),
      s('ó', 'o acute', ['accent', 'acute', 'latin'], 'symbolOAcute'),
      s('ô', 'o circumflex', ['accent', 'circumflex', 'latin'], 'symbolOCircumflex'),
      s('ö', 'o umlaut', ['accent', 'umlaut', 'latin'], 'symbolOUmlaut'),
      s('õ', 'o tilde', ['accent', 'tilde', 'latin'], 'symbolOTilde'),
      s('ø', 'o slash', ['accent', 'slash', 'latin'], 'symbolOSlash'),
      s('ú', 'u acute', ['accent', 'acute', 'latin'], 'symbolUAcute'),
      s('ü', 'u umlaut', ['accent', 'umlaut', 'latin'], 'symbolUUmlaut'),
      s('æ', 'ae ligature', ['ligature', 'ae', 'latin'], 'symbolAELigature'),
      s('œ', 'oe ligature', ['ligature', 'oe', 'latin'], 'symbolOELigature'),
      s('ß', 'Sharp s', ['eszett', 'sharp s', 'german', 'latin'], 'symbolSharpS'),
    ],
  },
]

/**
 * Filter the catalog by a free-text query against name, keywords, and the char
 * itself (case-insensitive), then drop any category left empty. An empty query
 * returns every category unchanged.
 */
export function filterSymbols(
  query: string,
  localizedNames?: ReadonlyMap<SymbolEntry, string>,
  locale?: string,
): SymbolCategory[] {
  const term = query.trim()
  if (!term) {
    return SYMBOL_CATALOG
  }
  const normalize = createSearchNormalizer(locale)
  const localizedQuery = normalize(term)
  const q = term.toLowerCase()
  const matches = (symbol: SymbolEntry) => {
    const localizedName = localizedNames?.get(symbol)
    return (
      symbol.char === term ||
      symbol.name.toLowerCase().includes(q) ||
      (localizedName !== undefined && normalize(localizedName).includes(localizedQuery)) ||
      (symbol.keywords ?? []).some((keyword) => keyword.toLowerCase().includes(q))
    )
  }
  return SYMBOL_CATALOG.map((category) => ({
    name: category.name,
    symbols: category.symbols.filter(matches),
  })).filter((category) => category.symbols.length > 0)
}
