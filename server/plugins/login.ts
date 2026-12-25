import { warnAboutLogin } from '~~/server/utils/loginConfig'
import { warnAboutServerInfoAccess } from '~~/server/utils/serverInfoConfig'

export default defineNitroPlugin(() => {
  warnAboutLogin()
  warnAboutServerInfoAccess()
})
