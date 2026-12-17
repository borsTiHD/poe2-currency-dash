import postgresConfig from './drizzle.postgres.config'
import sqliteConfig from './drizzle.sqlite.config'

export default process.env.NUXT_DATABASE_URL?.trim() ? postgresConfig : sqliteConfig
