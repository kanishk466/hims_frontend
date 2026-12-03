import { zodResolver } from '@hookform/resolvers/zod'
import type { FieldValues, Resolver } from 'react-hook-form'
import type { z } from 'zod'

/**
 * zodResolver typed to the schema's output. An optional text field arrives as null from the server
 * and leaves the schema as '' (see validators.ts), so the resolver's input type is wider than the
 * form's values. The form values are the output, so the resolver is typed to match.
 */
export function zodResolverFor<S extends z.ZodType>(schema: S): Resolver<z.output<S> & FieldValues> {
  const resolve = zodResolver as unknown as (s: S) => Resolver<z.output<S> & FieldValues>
  return resolve(schema)
}
