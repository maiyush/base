/**
 * The four field-order lists of `table` (`fieldOrderList/Form/Filter/
 * Detail`) and the `fields` + orders pair that the `$addToSet`/`$pull` of the relationship
 * migrations wrote literally. Values only: runs as a standalone script,
 * like the other migration `_shared.*` files.
 */
export const FIELD_ORDER_KEYS = [
  'fieldOrderList',
  'fieldOrderForm',
  'fieldOrderFilter',
  'fieldOrderDetail',
] as const

export type FieldOrderKey = (typeof FIELD_ORDER_KEYS)[number]

export class FieldOrder {
  /**
   * `{ fields: value, fieldOrderList: value, ... }`: the same value in `fields` and
   * in the four orders, for `$addToSet` (one id) or `$pull` (one id or `{ $in }`).
   */
  static fieldRefs<T>(value: T): Record<'fields' | FieldOrderKey, T> {
    return {
      fields: value,
      fieldOrderList: value,
      fieldOrderForm: value,
      fieldOrderFilter: value,
      fieldOrderDetail: value,
    }
  }
}
