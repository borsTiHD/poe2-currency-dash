/**
 * Keeps links for signed-in people in step with their session, which ends on the server without a sign here:
 * checked when the tab becomes visible again and on the way to the login page. Call once in the app.
 */
export function useSessionSync() {
  const route = useRoute()
  const { refreshSession } = useAuthSession()

  function onVisibilityChange() {
    if (document.visibilityState === 'visible') void refreshSession()
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange)
    watch(() => route.path, (path) => {
      if (path === '/login') void refreshSession()
    })
  })
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisibilityChange))
}
