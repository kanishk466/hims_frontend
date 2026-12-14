/** Paper sizes for prints: sheet width on screen and the @page rule for the printer. */
export const PAGE_SIZES = {
  thermal: { width: '80mm', page: '80mm auto', margin: '3mm', padding: '3mm' },
  a5: { width: '148mm', page: 'A5', margin: '8mm', padding: '8mm' },
  a4: { width: '210mm', page: 'A4', margin: '12mm', padding: '12mm' },
  card: { width: '86mm', page: '86mm 54mm', margin: '0', padding: '3mm' },
  /** Laboratory (14-Dec): sample barcode label. */
  label: { width: '50mm', page: '50mm 25mm', margin: '0', padding: '1.5mm' },
} as const
export type PageSize = keyof typeof PAGE_SIZES
