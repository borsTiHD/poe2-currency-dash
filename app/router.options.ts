import type { RouterConfig } from 'nuxt/schema'
// Nuxt does not export its own options; only its alias leads there.
import defaults from '#app/../pages/runtime/router.options'
import { EXAMPLE_HASH, isDataHash } from '~/utils/hashData'

export default {
  /** Like Nuxt, but data behind `#` is not taken for the id of an element to scroll to. */
  scrollBehavior(to, from, savedPosition) {
    if (!isDataHash(to.hash)) return defaults.scrollBehavior!(to, from, savedPosition)
    // Opened from far down on small screens, and the whole page is another one then.
    if (to.hash === EXAMPLE_HASH && to.path === from.path) return savedPosition ?? { top: 0 }
    return to.path === from.path ? false : defaults.scrollBehavior!({ ...to, hash: '' }, from, savedPosition)
  }
} satisfies RouterConfig
