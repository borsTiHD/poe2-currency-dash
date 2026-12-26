/** One place for a stack in a special stash tab; positions are relative to the first slot at 2560x1440. */
export interface StashSlot {
  x: number
  y: number
  /** English name of the item that always lies here; null = free slot for any item. */
  name: string | null
}

export interface StashLayout {
  id: 'currency'
  slots: StashSlot[]
}

/** Side of a cell without its frame at 2560x1440. */
export const STASH_CELL_SIZE = 70

const FREE_SLOT_COLUMNS = [117, 198, 279, 360, 441, 522, 603]
const FREE_SLOT_ROWS = [630, 711]

/** Slot positions and names after https://github.com/turlockmike/poe2-stash-tracker (MIT), checked against version 1.0. */
const CURRENCY_SLOTS: Array<[number, number, string]> = [
  [0, 0, 'Orb of Transmutation'],
  [81, 0, 'Greater Orb of Transmutation'],
  [162, 0, 'Perfect Orb of Transmutation'],
  [0, 90, 'Orb of Augmentation'],
  [81, 90, 'Greater Orb of Augmentation'],
  [162, 90, 'Perfect Orb of Augmentation'],
  [0, 180, 'Regal Orb'],
  [81, 180, 'Greater Regal Orb'],
  [162, 180, 'Perfect Regal Orb'],
  [0, 270, 'Exalted Orb'],
  [81, 270, 'Greater Exalted Orb'],
  [162, 270, 'Perfect Exalted Orb'],
  [0, 360, 'Chaos Orb'],
  [81, 360, 'Greater Chaos Orb'],
  [162, 360, 'Perfect Chaos Orb'],
  [270, 0, 'Orb of Alchemy'],
  [360, 0, 'Vaal Orb'],
  [450, 0, 'Orb of Annulment'],
  [270, 90, 'Orb of Chance'],
  [360, 90, 'Fracturing Orb'],
  [450, 90, 'Divine Orb'],
  [315, 180, 'Mirror of Kalandra'],
  [405, 180, 'Hinekora\'s Lock'],
  [558, 0, 'Lesser Jeweller\'s Orb'],
  [639, 0, 'Greater Jeweller\'s Orb'],
  [720, 0, 'Perfect Jeweller\'s Orb'],
  [720, 90, 'Artificer\'s Orb'],
  [540, 207, 'Arcanist\'s Etcher'],
  [630, 207, 'Armourer\'s Scrap'],
  [720, 207, 'Blacksmith\'s Whetstone'],
  [630, 297, 'Glassblower\'s Bauble'],
  [720, 297, 'Gemcutter\'s Prism'],
  [720, 414, 'Scroll of Wisdom'],
  [225, 531, 'Transmutation Shard'],
  [315, 531, 'Regal Shard'],
  [405, 531, 'Chance Shard'],
  [495, 531, 'Artificer\'s Shard']
]

export const CURRENCY_LAYOUT: StashLayout = {
  id: 'currency',
  slots: [
    ...CURRENCY_SLOTS.map(([x, y, name]) => ({ x, y, name })),
    ...FREE_SLOT_ROWS.flatMap(y => FREE_SLOT_COLUMNS.map(x => ({ x, y, name: null })))
  ]
}
