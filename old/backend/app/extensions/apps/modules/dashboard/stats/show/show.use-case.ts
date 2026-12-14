import { USER_STATUS, type UserStatus } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import {
  UserRepository,
  type UserListCriteria,
} from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

export type DashboardStatsResponse = {
  readonly totals: {
    readonly tables: number
    readonly users: number
    readonly records: number
    readonly activeUsers: number
  }
  readonly tablesPerMonth: Array<{
    readonly month: string
    readonly tables: number
  }>
  readonly usersByStatus: Array<{
    readonly status: UserStatus
    readonly value: number
    readonly fill: string
  }>
  readonly recentActivity: Array<{
    readonly id: string
    readonly type: 'table_created' | 'user_created'
    readonly description: string
    readonly time: string
  }>
}

@Service()
export default class DashboardStatsShowUseCase {
  constructor(
    private readonly dateService: DateContract,
    private readonly tables: TableRepository,
    private readonly users: UserRepository,
    private readonly workspace: WorkspaceService,
    private readonly rows: RowRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The accounts the dashboard counts. `users` is not scoped (the account belongs to the
   * installation), so without this cut an environment's dashboard counted and
   * listed by name every user of the installation — including those of other
   * environments. Inside an environment, it counts only its members; in the
   * installation plane, which is the instance administration, it counts all.
   */
  private async usersInPlane(): Promise<UserListCriteria> {
    return {
      trashed: false,
      memberIds: await this.workspace.currentPlaneMemberIds(),
    }
  }

  async execute(
    payload: WithLocale,
  ): Promise<Either<HTTPException, DashboardStatsResponse>> {
    const t = this.i18n.translator(payload.locale)
    try {
      const tables = await this.tables.listActiveNewestFirst()
      const usersWhere = await this.usersInPlane()
      const [totalUsers, activeUsers, recentUsers] = await Promise.all([
        this.users.countMatching(usersWhere),
        this.users.countMatching({
          ...usersWhere,
          status: USER_STATUS.ACTIVE,
        }),
        this.users.recentMatching(usersWhere, 5),
      ])

      const totalTables = tables.length

      // Total records: iterates the dynamic tables in parallel, through the
      // facade's store (it is the one that knows which database they live in).
      const recordCounts = await Promise.all(
        tables.map(async (table) => {
          try {
            return await this.rows.countLive(table)
          } catch {
            // Table registered without a compilable schema (zero records)
            return 0
          }
        }),
      )
      const totalRecords = recordCounts.reduce((acc, n) => acc + n, 0)

      const months = this.dateService.lastMonths(6)
      const tablesPerMonth = months.map(({ key, label }) => ({
        month: label,
        tables: tables.filter(
          (t) => this.dateService.monthKey(t.createdAt) === key,
        ).length,
      }))

      const usersByStatus = [
        {
          status: USER_STATUS.ACTIVE,
          value: activeUsers,
          fill: 'var(--chart-1)',
        },
        {
          status: USER_STATUS.INACTIVE,
          value: totalUsers - activeUsers,
          fill: 'var(--chart-2)',
        },
      ]

      // Recent activity: last 5 tables + last 5 users, sorted by createdAt
      const tableActivities = [...tables]
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )
        .slice(0, 5)
        .map((table) => ({
          id: `table-${table._id}`,
          type: 'table_created' as const,
          description: t({
            key: 'ext_apps.dashboard_table_created',
            params: { name: table.name },
          }),
          time: new Date(table.createdAt).toISOString(),
        }))

      const userActivities = recentUsers.map((u) => ({
        id: `user-${u._id}`,
        type: 'user_created' as const,
        description: t({
          key: 'ext_apps.dashboard_user_created',
          params: { name: u.name },
        }),
        time: new Date(u.createdAt).toISOString(),
      }))

      const recentActivity = [...tableActivities, ...userActivities]
        .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
        .slice(0, 10)

      return right({
        totals: {
          tables: totalTables,
          users: totalUsers,
          records: totalRecords,
          activeUsers,
        },
        tablesPerMonth,
        usersByStatus,
        recentActivity,
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[dashboard > stats][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_apps.dashboard_stats_error'),
          'DASHBOARD_STATS_ERROR',
        ),
      )
    }
  }
}
