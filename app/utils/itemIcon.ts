import { itemIconName } from '~~/shared/utils/itemIcons'

type IconAddress = (icon: string) => string | undefined

const throughServer = (baseURL: string): IconAddress => icon => `${baseURL.replace(/\/$/, '')}/api/item-art?icon=${encodeURIComponent(icon)}`

let addressOf = throughServer('/')

/** Set once by `app/plugins/item-icons.ts`, the same for every visitor. */
export function setItemIconBase(baseURL: string) {
  addressOf = throughServer(baseURL)
}

/** The demo build has no server and names the pictures itself (`app/demo/demoApi.client.ts`). */
export function setItemIconAddress(address: IconAddress) {
  addressOf = address
}

/** Address to show for an icon of the API, the stored settings or `TYPICAL_CURRENCY_META`; undefined when there is no picture. */
export function itemIconUrl(image: string | null | undefined): string | undefined {
  const icon = itemIconName(image)
  return icon ? addressOf(icon) : image || undefined
}
