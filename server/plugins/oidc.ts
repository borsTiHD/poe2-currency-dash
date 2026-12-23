import { warnAboutOidc } from '~~/server/utils/oidcConfig'
import { warnAboutServerInfoAccess } from '~~/server/utils/serverInfoConfig'

export default defineNitroPlugin(() => {
  warnAboutOidc()
  warnAboutServerInfoAccess()
})
