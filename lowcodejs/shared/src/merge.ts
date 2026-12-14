/**
 * `T` and `U` in a single object, with `U`'s key beating `T`'s and the final type
 * flattened in the editor (`typescript.md` §8). Its own file, exported by the
 * `index.ts` (`architecture.md` §3.4).
 */
export type Merge<T, U> = {
  // regra 5 (Merge no lugar de `&`) não se aplica aqui: é a definição do próprio
  // Merge, não há como usá-lo para defini-lo.
  [K in keyof (T & U)]: (T & U)[K]
}
