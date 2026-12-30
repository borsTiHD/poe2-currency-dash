import { setItemIconBase } from '~/utils/itemIcon'

export default defineNuxtPlugin(() => {
  const { app, public: { demoBuild } } = useRuntimeConfig()
  if (!demoBuild) setItemIconBase(app.baseURL)
})
