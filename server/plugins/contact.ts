import { warnAboutContact, warnAboutRemovedSettings } from '~~/server/utils/userAgent'

export default defineNitroPlugin(() => {
  warnAboutContact()
  warnAboutRemovedSettings()
})
