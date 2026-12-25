/** Browser with a cookie jar that never follows redirects, for handlers behind h3's `toWebHandler`. */
export function createTestBrowser(handle: (request: Request) => Promise<Response>) {
  const jar = new Map<string, string>()
  const setCookies: string[] = []
  return {
    jar,
    setCookies,
    async request(path: string, init: RequestInit = {}): Promise<Response> {
      const headers = new Headers(init.headers)
      if (jar.size) headers.set('cookie', Array.from(jar, ([name, value]) => `${name}=${value}`).join('; '))
      const response = await handle(new Request(new URL(path, 'http://10.0.0.5:3000'), { ...init, headers }))
      for (const cookie of response.headers.getSetCookie()) {
        setCookies.push(cookie)
        const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!
        if (!value || /max-age=0/i.test(cookie)) jar.delete(name!)
        else jar.set(name!, value)
      }
      return response
    }
  }
}

export type TestBrowser = ReturnType<typeof createTestBrowser>
