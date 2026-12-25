const PRIVATE_SUFFIXES = ['.localhost', '.local', '.lan', '.internal', '.home.arpa']

function isPrivateIpv4(host: string): boolean {
  const parts = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host)
  if (!parts) return false
  const [a, b] = [Number(parts[1]), Number(parts[2])]
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    // Link-local and the shared range of VPNs like Tailscale.
    || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)
}

/** Whether a `URL.hostname` can only belong to this device or a private network, never to a public address. */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  if (host.startsWith('[')) return host === '[::1]' || /^\[(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/.test(host)
  if (/^[\d.]+$/.test(host)) return isPrivateIpv4(host)
  return (host.length > 0 && !host.includes('.')) || PRIVATE_SUFFIXES.some(suffix => host.endsWith(suffix))
}

/** Without https everybody on the way could read the password, so it is only accepted within a private network. */
export function allowsPasswordLogin(url: Pick<URL, 'protocol' | 'hostname'>): boolean {
  return url.protocol === 'https:' || (url.protocol === 'http:' && isPrivateHost(url.hostname))
}
