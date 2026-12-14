/**
 * The common skeleton of CPF and CNPJ: digits only, exact length, a repeated
 * run refused (it closes the math and is invalid) and the last two digits
 * checked. `digitFor(digits, n)` is the expected digit over the first `n`;
 * weights and remainders belong to each document.
 */
export class CheckDigits {
  static matches(input: {
    readonly value: string
    readonly length: number
    readonly digitFor: (digits: string, upTo: number) => number
  }): boolean {
    const digits = CheckDigits.only(input.value)
    if (digits.length !== input.length) return false
    if (/^(\d)\1+$/.test(digits)) return false

    return (
      input.digitFor(digits, input.length - 2) ===
        Number(digits[input.length - 2]) &&
      input.digitFor(digits, input.length - 1) ===
        Number(digits[input.length - 1])
    )
  }

  /** The document without the mask. */
  static only(value: string): string {
    return value.replace(/\D/g, '')
  }
}
