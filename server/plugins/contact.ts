import { warnAboutContact } from '~~/server/utils/userAgent'

export default defineNitroPlugin(() => {
  warnAboutContact()
})
