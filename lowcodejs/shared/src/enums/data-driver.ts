/**
 * The database of the data tables, chosen once at setup and immutable. The
 * system always lives in Mongo.
 */
export const DATA_DRIVER = {
  MONGO: 'mongo',
  POSTGRES: 'postgres',
} as const

export type DataDriver = (typeof DATA_DRIVER)[keyof typeof DATA_DRIVER]

export const DATA_DRIVERS: ReadonlyArray<DataDriver> =
  Object.values(DATA_DRIVER)
