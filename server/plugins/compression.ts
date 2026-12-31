import { compressResponse } from '~~/server/utils/compression'

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('beforeResponse', compressResponse)
})
