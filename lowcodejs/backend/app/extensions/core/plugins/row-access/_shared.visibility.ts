/**
 * The value of the visibility field as it is stored: DROPDOWN keeps an array. The
 * guard and `RowAccessProvisioner` (default and backfill) store it the same way.
 */
export function asVisibilityArray(value: string): [string] {
  return [value]
}
