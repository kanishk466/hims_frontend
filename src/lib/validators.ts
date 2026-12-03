import { z } from 'zod'

/** Indian mobile: 10 digits starting 6–9. */
export const mobileSchema = z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number')
export const pinCodeSchema = z.string().regex(/^\d{6}$/, 'Enter a 6-digit PIN code')
export const phoneSchema = z.string().regex(/^[0-9+\-\s]{8,16}$/, 'Enter a phone number with STD code')

/**
 * Optional text. The server sends null for a blank value and the form must see ''. A missing key
 * stays undefined (so the output type matches the old `.optional()` fields). null becomes '' so a
 * cleared field is still sent to the server and actually cleared.
 */
export const optionalText = z
  .string()
  .nullish()
  .transform((v) => (v === undefined ? undefined : (v ?? '').trim()))
  .optional()

/** Optional text that, when filled, must match a pattern. Blank counts as "not given". */
export const optionalPattern = (re: RegExp, message: string) => optionalText.refine((v) => !v || re.test(v), message)

export const optionalEmail = optionalText.refine((v) => !v || z.email().safeParse(v).success, 'Enter a valid email or leave it blank')

export const optionalMobile = optionalPattern(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number or leave it blank')

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/
export const CLINIC_CODE_RE = /^[a-z][a-z0-9-]{2,19}$/
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
