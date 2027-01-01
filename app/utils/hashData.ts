/** Links that carry data behind `#`, where it never reaches the server: a search of the item editor, a shared set. */
export const SEARCH_HASH = '#search&'
export const SET_HASH = '#set='

/** Such a part of the address is no element of the page to scroll to. */
export const isDataHash = (hash: string): boolean => [SEARCH_HASH, SET_HASH].some(prefix => hash.startsWith(prefix))
