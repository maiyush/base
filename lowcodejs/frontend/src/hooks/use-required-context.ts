import React from 'react'

/**
 * The context of a compound, for the parts that only work inside the root.
 *
 * Outside it the error says **which** part (`consumer`) was left without **which** root
 * (`root`): without both names the stack only reports "missing provider" and leaves
 * the search to whoever reads it. It was the same `use` + `throw` written in each
 * compound context.
 */
export function useRequiredContext<T>(
  context: React.Context<T | null>,
  consumer: string,
  root: string,
): T {
  const value = React.use(context)
  if (!value) {
    throw new Error(`\`${consumer}\` precisa estar dentro de \`${root}\``)
  }
  return value
}
