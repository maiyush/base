/** Types of `env-migrate.mjs`, the script's plain JavaScript: only what the spec imports. */
export class EnvMigration {
  static ORDER: string[]
  static COMPOSE: string[]
  static BUILD: string[]
  static FRONTEND: string[]
  static RENAMED: Record<string, string>
  static MIN_SECRET: number
  static parse(text: string): Map<string, string>
  static secret(): string
  static usable(value: string | undefined, cookieSecret: string): boolean
  static migrate(old: Map<string, string>): {
    env: Map<string, string>
    notes: string[]
  }
  static url(value: string): URL | null
  static render(env: Map<string, string>, keys?: string[]): string
  static split(): { backend: string[]; frontend: string[] }
}
