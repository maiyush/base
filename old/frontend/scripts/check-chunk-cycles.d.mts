/** Types of `check-chunk-cycles.mjs`, so the spec imports it under `strict`. */
export declare class ChunkCycleChecker {
  static CHUNK_EXTENSIONS: ReadonlyArray<string>
  static staticImports(source: string): Array<string>
  static chunkFiles(dir: string): Array<string>
  static graph(dir: string): Map<string, Array<string>>
  static cycles(graph: Map<string, Array<string>>): Array<Array<string>>
  static run(outputDir: string): number
}
