import { setDatabaseFactory } from '~~/server/utils/db'
import { openTestPostgres } from '../helpers/postgres'

setDatabaseFactory(openTestPostgres)
