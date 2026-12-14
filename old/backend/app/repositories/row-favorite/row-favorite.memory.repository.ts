import { RowFavoriteRepository } from './row-favorite.repository'

/** `RowFavoriteRepository` over a `Set`, for the use-case unit specs (`domain.md` §5.3). */
export class RowFavoriteMemoryRepository extends RowFavoriteRepository {
  private readonly marks = new Set<string>()

  async rowIdsOf(user: string, table: string): Promise<string[]> {
    const prefix = `${user}:${table}:`
    return [...this.marks]
      .filter((mark) => mark.startsWith(prefix))
      .map((mark) => mark.slice(prefix.length))
  }

  async add(user: string, table: string, row: string): Promise<void> {
    this.marks.add(this.key(user, table, row))
  }

  async remove(user: string, table: string, row: string): Promise<void> {
    this.marks.delete(this.key(user, table, row))
  }

  private key(user: string, table: string, row: string): string {
    return `${user}:${table}:${row}`
  }
}
