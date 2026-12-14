export type PermissionProps = {
  /** The capability key (`TABLE_PERMISSION` or `AREA_CAPABILITY`). */
  readonly slug: string
  readonly name: string
  readonly description: string | null
}

/**
 * A permission of the installation catalog: a table action or an area
 * capability that a group grants. The catalog is fixed by the code and
 * identified by the slug, so the entity is thin: no transition, no fact
 * (`domain.md` §1, intensity in proportion). Persistence is the
 * `PermissionRepository`.
 */
export class Permission {
  private constructor(private readonly props: PermissionProps) {}

  static define(props: PermissionProps): Permission {
    return new Permission({ ...props })
  }

  get slug(): string {
    return this.props.slug
  }

  snapshot(): Readonly<PermissionProps> {
    return { ...this.props }
  }
}
