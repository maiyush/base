/**
 * Where a Mongo connection string points. Test bootstrap and dev seeds refuse to run
 * against a database that is not on this machine (`backend.md` §7, `DECISIONS.md` #242):
 * the guard looks at the host in the URL, never at `NODE_ENV`, which a script can force.
 */
export class DatabaseTarget {
  private static readonly LOOPBACK = new Set([
    'localhost',
    '127.0.0.1',
    '::1',
    '[::1]',
  ])

  /** Hosts of a `mongodb://` or `mongodb+srv://` URL (a replica set lists several). */
  static hosts(url: string): string[] {
    const authority = url
      .replace(/^mongodb(\+srv)?:\/\//, '')
      .replace(/[/?].*$/, '')
      .replace(/^.*@/, '')
    if (authority === '') return []
    return authority
      .split(',')
      .map((entry) => entry.replace(/^(\[[^\]]*\]|[^:]*).*$/, '$1'))
  }

  static isLocal(url: string): boolean {
    if (url.startsWith('mongodb+srv://')) return false
    const hosts = DatabaseTarget.hosts(url)
    if (hosts.length === 0) return false
    return hosts.every((host) => DatabaseTarget.LOOPBACK.has(host))
  }

  /** Reason not to touch the database behind `url`, or `null`. */
  static refusal(url: string, purpose: string): string | null {
    if (DatabaseTarget.isLocal(url)) return null
    return `${purpose} recusado: o banco em DATABASE_URL nao esta nesta maquina (host ${DatabaseTarget.hosts(url).join(',')})`
  }
}
