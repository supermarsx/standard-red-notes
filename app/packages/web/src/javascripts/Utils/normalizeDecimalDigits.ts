const alternateDecimalDigits = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９'

/** Convert Arabic-Indic, Persian, and full-width digits to ASCII for numeric inputs. */
export function normalizeDecimalDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹０-９]/g, (digit) => String(alternateDecimalDigits.indexOf(digit) % 10))
}
