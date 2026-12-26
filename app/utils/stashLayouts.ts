import type { ExchangeType } from '~~/shared/types/poe'

/** One place for a stack in a special stash tab; positions are relative to the first slot at 2560x1440. */
export interface StashSlot {
  x: number
  y: number
  /** English name of the item that always lies here; null = free slot for any item. */
  name: string | null
  /** Side of the cell without its frame when it is not `STASH_CELL_SIZE`. */
  size?: number
  /** Width of the few cells that are not square. */
  width?: number
}

export const STASH_LAYOUT_IDS = ['currency', 'runes', 'kalguuran', 'soulCores', 'idols', 'augments', 'essence', 'delirium', 'ritual', 'fragments', 'abyss', 'expedition', 'breach'] as const
export type StashLayoutId = typeof STASH_LAYOUT_IDS[number]

export interface StashLayout {
  id: StashLayoutId
  /** Categories its items belong to. */
  types: ExchangeType[]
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
  types: ['Currency'],
  slots: [
    ...CURRENCY_SLOTS.map(([x, y, name]) => ({ x, y, name })),
    ...FREE_SLOT_ROWS.flatMap(y => FREE_SLOT_COLUMNS.map(x => ({ x, y, name: null })))
  ]
}

/** Slots of one row from left to right. */
function row(y: number, columns: number[], names: Array<string | null>, shape: Pick<StashSlot, 'size' | 'width'> = {}): StashSlot[] {
  return columns.map((x, index) => ({ x, y, name: names[index] ?? null, ...shape }))
}

/**
 * Measured in screenshots of version 1.0 at 2560x1440. The names come from comparing the (faded) icon of every slot
 * with the item icons.
 */
const OTHER_LAYOUTS: StashLayout[] = [
  {
    id: 'runes',
    types: ['Runes'],
    slots: [
      ...row(0, [0, 81, 163, 279, 361, 442, 558, 639, 721], ['Lesser Desert Rune', 'Desert Rune', 'Greater Desert Rune', 'Lesser Glacial Rune', 'Glacial Rune', 'Greater Glacial Rune', 'Lesser Storm Rune', 'Storm Rune', 'Greater Storm Rune']),
      ...row(90, [0, 81, 163, 279, 360, 442, 558, 639, 721], ['Lesser Iron Rune', 'Iron Rune', 'Greater Iron Rune', 'Lesser Body Rune', 'Body Rune', 'Greater Body Rune', 'Lesser Mind Rune', 'Mind Rune', 'Greater Mind Rune']),
      ...row(180, [1, 82, 163, 280, 361, 442, 558, 640, 721], ['Lesser Rebirth Rune', 'Rebirth Rune', 'Greater Rebirth Rune', 'Lesser Inspiration Rune', 'Inspiration Rune', 'Greater Inspiration Rune', 'Lesser Stone Rune', 'Stone Rune', 'Greater Stone Rune']),
      ...row(270, [0, 82, 163, 279, 361, 442, 558, 639, 721], ['Lesser Robust Rune', 'Robust Rune', 'Greater Robust Rune', 'Lesser Adept Rune', 'Adept Rune', 'Greater Adept Rune', 'Lesser Resolve Rune', 'Resolve Rune', 'Greater Resolve Rune']),
      ...row(360, [140, 221, 302, 419, 500, 581], ['Lesser Ward Rune', 'Ward Rune', 'Greater Ward Rune', 'Lesser Charging Rune', 'Charging Rune', 'Greater Charging Rune']),
      ...row(468, [1, 91, 181, 271, 541, 631, 721], ['Greater Rune of Leadership', 'Greater Rune of Tithing', 'Greater Rune of Alacrity', 'Greater Rune of Nobility', 'Farrul\'s Rune of the Hunt', 'Thane Myrk\'s Rune of Summer', 'Lady Hestra\'s Rune of Winter']),
      ...row(558, [1, 91, 181, 271, 361, 451, 541, 631, 721], ['Thane Leld\'s Rune of Spring', 'Fenumus\' Rune of Agony', 'Thane Girt\'s Rune of Wildness', 'Hedgewitch Assandra\'s Rune of Wisdom', 'Saqawal\'s Rune of the Sky', 'The Greatwolf\'s Rune of Willpower', 'Craiceann\'s Rune of Recovery', 'Craiceann\'s Rune of Warding', 'Countess Seske\'s Rune of Archery']),
      ...row(648, [1, 91, 181, 271, 361, 451, 541, 631, 721], ['Saqawal\'s Rune of Erosion', 'Saqawal\'s Rune of Memory', 'The Greatwolf\'s Rune of Claws', 'Courtesan Mannan\'s Rune of Cruelty', 'Thane Grannell\'s Rune of Mastery', 'Fenumus\' Rune of Spinning', 'Fenumus\' Rune of Draining', 'Farrul\'s Rune of Grace', 'Farrul\'s Rune of the Chase'])
    ]
  },
  {
    id: 'kalguuran',
    types: ['Runes'],
    slots: [
      ...row(0, [0, 90, 180, 270, 360, 450, 540, 630, 720], ['Warding Rune of Reinforcement', 'Warding Rune of Protection', 'Warding Rune of Disintegration', 'Warding Rune of Symbiosis', 'Warding Rune of Stability', 'Warding Rune of Glancing', 'Warding Rune of Armature', 'Warding Rune of Obsession', 'Warding Rune of Equinox']),
      ...row(90, [0, 90, 180, 270, 360, 450, 585, 675], ['Warding Rune of Desperation', 'Warding Rune of Courage', 'Warding Rune of Nourishment', 'Warding Rune of Heart', 'Warding Rune of Annihilation', 'Warding Rune of Salvaging', 'Warding Rune of Bodyguards', 'Warding Rune of Hollowing']),
      ...row(189, [0, 90, 180, 270, 360, 450, 540, 630, 720], ['Ancient Rune of Splinters', 'Ancient Rune of Dueling', 'Ancient Rune of the Titan', 'Ancient Rune of Shattering', 'Ancient Rune of Prowess', 'Ancient Rune of Control', 'Ancient Rune of Discovery', 'Ancient Rune of Decay', 'Ancient Rune of Witchcraft']),
      ...row(279, [0, 90, 180, 270, 360, 450, 540], ['Ancient Rune of the Horde', 'Ancient Rune of Animosity', 'Ancient Rune of Detonation', 'Ancient Rune of Retaliation', 'Ancient Rune of Extraction', 'Ancient Rune of Blades', 'Ancient Rune of Mechanism']),
      ...row(369, [0, 90, 180, 270, 360, 450, 540, 630, 720], ['Rune of Vitality', 'Rune of the Hunt', 'Rune of Liberation', 'Rune of Culmination', 'Rune of Renown', 'Rune of Accumulation', 'Rune of Foundations', 'Rune of the Prism', 'Rune of the Blossom']),
      ...row(459, [0, 90, 180, 270], ['Rune of Consistency', 'Rune of Reach', 'Rune of Vital Flame', 'Rune of Confrontation']),
      ...row(558, [90, 180, 270, 360, 450, 540, 630], ['Passion of Aldur', 'Breath of Aldur', 'Ire of Aldur', 'Betrayal of Aldur', 'Serle\'s Triumph', 'Cadigan\'s Epiphany', 'Astrid\'s Creativity']),
      ...row(648, [0, 90, 180, 270, 360, 450, 540, 720], ['Uhtred\'s Sidereus', 'Kolr\'s Hunt', 'Vorana\'s Carnage', 'Thrud\'s Might', 'Medved\'s Tending', 'Katla\'s Gloom', 'Masterwork Rune', 'Aldur\'s Legacy'])
    ]
  },
  {
    id: 'soulCores',
    types: ['SoulCores'],
    slots: [
      ...row(0, [0, 90, 180, 270, 360, 450, 540, 630], ['Soul Core of Topotante', 'Soul Core of Tacati', 'Soul Core of Opiloti', 'Soul Core of Jiquani', 'Soul Core of Zalatl', 'Soul Core of Citaqualotl', 'Soul Core of Puhuarte', 'Soul Core of Tzamoto']),
      ...row(90, [0, 90, 180, 270, 360, 450, 540, 630], ['Soul Core of Xopec', 'Soul Core of Quipolatl', 'Soul Core of Ticaba', 'Soul Core of Atmohua', 'Soul Core of Cholotl', 'Soul Core of Zantipi', 'Soul Core of Azcapa', 'Soul Core of Vizoma']),
      ...row(207, [0, 90, 180, 270, 360, 450, 540, 630], ['Atmohua\'s Soul Core of Retreat', 'Hayoxi\'s Soul Core of Heatproofing', 'Zalatl\'s Soul Core of Insulation', 'Topotante\'s Soul Core of Dampening', 'Cholotl\'s Soul Core of War', 'Quipolatl\'s Soul Core of Flow', 'Tzamoto\'s Soul Core of Ferocity', 'Uromoti\'s Soul Core of Attenuation']),
      ...row(297, [45, 135, 225, 315, 405, 495, 585], ['Opiloti\'s Soul Core of Assault', 'Guatelitzi\'s Soul Core of Endurance', 'Xopec\'s Soul Core of Power', 'Estazunti\'s Soul Core of Convalescence', 'Tacati\'s Soul Core of Affliction', 'Xipocado\'s Soul Core of Dominion', 'Citaqualotl\'s Soul Core of Foulness']),
      ...row(414, [45, 135, 225, 315, 405, 495, 585], ['Jiquani\'s Soul Core of Automation', 'Jiquani\'s Soul Core of Malediction', 'Jiquani\'s Soul Core of Targeting', 'Jiquani\'s Soul Core of Rallying', 'Jiquani\'s Soul Core of Radiance', 'Jiquani\'s Soul Core of Severing', 'Jiquani\'s Soul Core of Rippling']),
      ...row(504, [90, 180, 270, 360, 450, 540], ['Jiquani\'s Soul Core of Quaking', 'Jiquani\'s Soul Core of Munitions', 'Jiquani\'s Soul Core of Snares', 'Jiquani\'s Soul Core of Abundance', 'Jiquani\'s Soul Core of Squalls', 'Jiquani\'s Soul Core of Thundering']),
      ...row(621, [180, 270, 360, 450], ['Atziri\'s Soul Core of Devotion', 'Atziri\'s Soul Core of Vitality', 'Atziri\'s Soul Core of Alacrity', 'Atziri\'s Soul Core of Inoculation'])
    ]
  },
  {
    id: 'idols',
    types: ['Idols'],
    slots: [
      ...row(0, [0, 90, 180, 270, 360, 450, 540, 630], ['Snake Idol', 'Primate Idol', 'Owl Idol', 'Cat Idol', 'Wolf Idol', 'Boar Idol', 'Bear Idol', 'Ox Idol']),
      ...row(108, [45, 135, 225, 315, 405, 495, 585], ['Stag Idol', 'Rabbit Idol', 'Fox Idol', 'Panther Idol', 'Stoat Idol', 'Hawk Idol', 'Bat Idol']),
      ...row(261, [45, 135, 225, 315, 405, 495, 585], ['Idol of Sirrius', 'Idol of Thruldana', 'Idol of Grold', 'Idol of Eeshta', 'Idol of Egrin', 'Idol of Maxarius', 'Idol of Ralakesh']),
      ...row(414, [45, 135, 225, 315, 405, 495, 585], ['Idol of Greust', 'Idol of Yeena', 'Idol of Eramir', 'Idol of Oak', 'Idol of Alira', 'Idol of Kraityn', 'Idol of Silk']),
      ...row(567, [225, 315, 405], ['Idol of the Sycophant', 'Idol of the Martyr', 'Idol of the Pharisee'])
    ]
  },
  {
    id: 'augments',
    types: ['Runes', 'SoulCores', 'Idols', 'Abyss'],
    slots: [
      ...row(0, [0, 90, 180, 270], ['Amanamu\'s Gaze', 'Tecrod\'s Gaze', 'Kurgal\'s Gaze', 'Ulaman\'s Gaze']),
      ...row(153, [0, 90, 180, 270], ['Guatelitzi\'s Thesis', 'Citaqualotl\'s Thesis', 'Jiquani\'s Thesis', 'Quipolatl\'s Thesis']),
      ...row(306, [135], ['Raven-Touched Shard']),
      ...row(459, [0, 90, 180, 270], ['Emergent Vigour', 'Emergent Possibility', 'Emergent Protection', 'Emergent Instinct']),
      ...row(612, [0, 90, 180, 270], ['Carved Cunning', 'Carved Majesty', 'Carved Mischief', 'Carved Tenacity'])
    ]
  },
  {
    id: 'essence',
    types: ['Essences'],
    slots: [
      ...row(0, [0, 72, 144, 221, 481, 553, 625, 701], ['Lesser Essence of the Body', 'Essence of the Body', 'Greater Essence of the Body', 'Perfect Essence of the Body', 'Lesser Essence of Command', 'Essence of Command', 'Greater Essence of Command', 'Perfect Essence of Command'], { size: 63 }),
      ...row(81, [0, 72, 144, 221, 481, 553, 625, 701], ['Lesser Essence of the Mind', 'Essence of the Mind', 'Greater Essence of the Mind', 'Perfect Essence of the Mind', 'Lesser Essence of Abrasion', 'Essence of Abrasion', 'Greater Essence of Abrasion', 'Perfect Essence of Abrasion'], { size: 63 }),
      ...row(162, [0, 72, 144, 221, 481, 553, 625, 701], ['Lesser Essence of Enhancement', 'Essence of Enhancement', 'Greater Essence of Enhancement', 'Perfect Essence of Enhancement', 'Lesser Essence of Sorcery', 'Essence of Sorcery', 'Greater Essence of Sorcery', 'Perfect Essence of Sorcery'], { size: 63 }),
      ...row(243, [0, 72, 144, 221, 481, 553, 625, 701], ['Lesser Essence of Flames', 'Essence of Flames', 'Greater Essence of Flames', 'Perfect Essence of Flames', 'Lesser Essence of Haste', 'Essence of Haste', 'Greater Essence of Haste', 'Perfect Essence of Haste'], { size: 63 }),
      ...row(324, [0, 72, 144, 221, 315, 387, 481, 553, 625, 701], ['Lesser Essence of Insulation', 'Essence of Insulation', 'Greater Essence of Insulation', 'Perfect Essence of Insulation', null, null, 'Lesser Essence of Alacrity', 'Essence of Alacrity', 'Greater Essence of Alacrity', 'Perfect Essence of Alacrity'], { size: 63 }),
      ...row(405, [0, 72, 144, 221, 315, 387, 481, 553, 625, 701], ['Lesser Essence of Ice', 'Essence of Ice', 'Greater Essence of Ice', 'Perfect Essence of Ice', null, null, 'Lesser Essence of Seeking', 'Essence of Seeking', 'Greater Essence of Seeking', 'Perfect Essence of Seeking'], { size: 63 }),
      ...row(486, [0, 72, 144, 221, 315, 387, 481, 553, 625, 701], ['Lesser Essence of Thawing', 'Essence of Thawing', 'Greater Essence of Thawing', 'Perfect Essence of Thawing', 'Essence of Hysteria', 'Essence of Horror', 'Lesser Essence of Battle', 'Essence of Battle', 'Greater Essence of Battle', 'Perfect Essence of Battle'], { size: 63 }),
      ...row(567, [0, 72, 144, 221, 315, 387, 481, 553, 625, 701], ['Lesser Essence of Electricity', 'Essence of Electricity', 'Greater Essence of Electricity', 'Perfect Essence of Electricity', 'Essence of Delirium', 'Essence of Insanity', 'Lesser Essence of the Infinite', 'Essence of the Infinite', 'Greater Essence of the Infinite', 'Perfect Essence of the Infinite'], { size: 63 }),
      ...row(648, [0, 72, 144, 221, 315, 387, 481, 553, 625, 701], ['Lesser Essence of Grounding', 'Essence of Grounding', 'Greater Essence of Grounding', 'Perfect Essence of Grounding', 'Essence of the Abyss', 'Essence of the Breach', 'Lesser Essence of Opulence', 'Essence of Opulence', 'Greater Essence of Opulence', 'Perfect Essence of Opulence'], { size: 63 }),
      ...row(729, [0, 72, 144, 221, 315, 387], ['Lesser Essence of Ruin', 'Essence of Ruin', 'Greater Essence of Ruin', 'Perfect Essence of Ruin', 'Essence of the Sanguar', 'Bloodbound Essence'], { size: 63 })
    ]
  },
  {
    id: 'delirium',
    types: ['Delirium', 'Fragments'],
    slots: [
      ...row(0, [244, 352], ['Simulacrum Splinter', 'Simulacrum']),
      ...row(90, [297], ['Raven\'s Reflection']),
      ...row(189, [0, 89, 180, 414, 504, 594], ['Diluted Liquid Ire', 'Diluted Liquid Guilt', 'Diluted Liquid Greed', 'Liquid Disgust', 'Liquid Despair', 'Concentrated Liquid Fear']),
      ...row(238, [297], [null]),
      ...row(279, [45, 135, 459, 549], ['Liquid Paranoia', 'Liquid Envy', 'Concentrated Liquid Suffering', 'Concentrated Liquid Isolation']),
      ...row(328, [297], [null]),
      ...row(391, [0, 90, 180, 414, 504, 594], ['Ancient Diluted Liquid Ire', 'Ancient Diluted Liquid Guilt', 'Ancient Diluted Liquid Greed', 'Ancient Liquid Disgust', 'Ancient Liquid Despair', 'Ancient Concentrated Liquid Fear']),
      ...row(418, [297], [null]),
      ...row(481, [45, 135, 459, 549], ['Ancient Liquid Paranoia', 'Ancient Liquid Envy', 'Ancient Concentrated Liquid Suffering', 'Ancient Concentrated Liquid Isolation']),
      ...row(598, [18, 110, 203, 386, 478, 571], ['Potent Liquid Melancholy', 'Potent Liquid Ferocity', 'Potent Liquid Contempt', 'Ancient Potent Liquid Melancholy', 'Ancient Potent Liquid Ferocity', 'Ancient Potent Liquid Contempt'])
    ]
  },
  {
    id: 'ritual',
    types: ['Ritual', 'Fragments'],
    slots: [
      ...row(0, [127, 395], ['An Audience with the King', 'Call of the Shadows']),
      ...row(1, [224], ['Head of the King'], { size: 70, width: 144 }),
      ...row(135, [127, 320, 401], ['Omen of Homogenising Coronation', 'Omen of Gambling', 'Omen of Bartering']),
      ...row(252, [0, 81, 162, 279, 360, 441], ['Omen of Sinistral Exaltation', 'Omen of Dextral Exaltation', 'Omen of Greater Exaltation', 'Omen of Sinistral Erasure', 'Omen of Dextral Erasure', 'Omen of Whittling']),
      ...row(333, [40, 121, 279, 360, 441, 522], ['Omen of Homogenising Exaltation', 'Omen of Catalysing Exaltation', 'Omen of Chaotic Rarity', 'Omen of Chaotic Quantity', 'Omen of Chaotic Monsters', 'Omen of Chaotic Effectiveness']),
      ...row(450, [23, 103, 220, 301, 418, 499], ['Omen of Sinistral Annulment', 'Omen of Dextral Annulment', 'Omen of Chance', 'Omen of the Ancients', 'Omen of the Blessed', 'Omen of Sanctification']),
      ...row(567, [23, 103], ['Omen of Dextral Crystallisation', 'Omen of Sinistral Crystallisation']),
      ...row(702, [0, 81, 162, 279, 360, 441, 522], ['Omen of Resurgence', 'Omen of Amelioration', 'Omen of Refreshment', 'Omen of the Hunt', 'Omen of Answered Prayers', 'Omen of Secret Compartments', 'Omen of Reinforcements'])
    ]
  },
  {
    id: 'fragments',
    types: ['Fragments', 'Breach'],
    slots: [
      ...row(0, [251, 332, 413], ['Ancient Crisis Fragment', 'Weathered Crisis Fragment', 'Faded Crisis Fragment']),
      ...row(46, [547], ['Shattered Triskelion'], { size: 140 }),
      ...row(117, [36, 127, 332], ['Breach Splinter', 'Breachstone', 'Origin Spark']),
      ...row(208, [46, 297, 547], ['Breachlord Sac', 'Origin Cradle', 'The Triskelion Reforged'], { size: 140 }),
      ...row(413, [0, 250, 367, 457, 547, 664], ['An Audience with the King', 'Call of the Shadows', 'Simulacrum Splinter', 'Simulacrum', 'Raven\'s Reflection', 'Kulemak\'s Invitation']),
      ...row(413, [90], ['Head of the King'], { size: 70, width: 140 }),
      ...row(548, [251, 332, 413], ['Deadly Fate', 'Cowardly Fate', 'Victorious Fate'])
    ]
  },
  {
    id: 'abyss',
    types: ['Abyss', 'Ritual', 'Fragments'],
    slots: [
      ...row(0, [308], ['Kulemak\'s Invitation']),
      ...row(133, [308], ['Preserved Cranium']),
      ...row(221, [220, 308, 395], ['Gnawed Jawbone', 'Preserved Jawbone', 'Ancient Jawbone']),
      ...row(309, [176, 265, 353, 441], ['Gnawed Collarbone', 'Preserved Collarbone', 'Ancient Collarbone', 'Altered Collarbone']),
      ...row(397, [220, 308, 395], ['Gnawed Rib', 'Preserved Rib', 'Ancient Rib']),
      ...row(486, [308], ['Preserved Vertebrae']),
      ...row(617, [0, 88, 175, 265, 353, 441, 529, 617], ['Omen of Abyssal Echoes', 'Omen of the Sovereign', 'Omen of the Liege', 'Omen of the Blackblooded', 'Omen of Putrefaction', 'Omen of Light', 'Omen of Sinistral Necromancy', 'Omen of Dextral Necromancy'])
    ]
  },
  {
    id: 'expedition',
    types: ['Verisium', 'Expedition', 'Ritual', 'Fragments'],
    slots: [
      ...row(0, [90, 180, 270, 360, 450], ['Expedition Logbook', 'Medved\'s Saga', 'Vorana\'s Saga', 'Uhtred\'s Saga', 'Olroth\'s Saga']),
      ...row(128, [155, 315], ['Shattered Triskelion', 'The Triskelion Reforged'], { size: 140 }),
      ...row(296, [135, 225, 405], ['Verisium', 'Exceptional Verisium', 'Liquid Verisium']),
      ...row(387, [135, 225, 315, 405], ['Medved\'s Crest of the Circle', 'Vorana\'s Crest of the Scythe', 'Uhtred\'s Crest of the Chalice', 'Olroth\'s Crest of the Sun']),
      ...row(486, [0, 90, 180, 270, 360, 450, 540], ['Runic Alloy', 'Adaptive Alloy', 'Protective Alloy', 'Expansive Alloy', 'Swift Alloy', 'Cyclonic Alloy', 'Prismatic Alloy']),
      ...row(576, [45, 135, 225, 315, 405, 495], ['Mystic Alloy', 'Sovereign Alloy', 'Celestial Alloy', 'Transcendent Alloy', 'The Runebinder\'s Alloy', 'The Runefather\'s Alloy']),
      ...row(675, [135, 225, 315, 405], ['Blazing Flux', 'Chilling Flux', 'Crackling Flux', 'Void Flux'])
    ]
  },
  {
    id: 'breach',
    types: ['Breach', 'Fragments'],
    slots: [
      ...row(0, [225, 315], ['Breach Splinter', 'Breachstone']),
      ...row(90, [235], ['Breachlord Sac'], { size: 140 }),
      ...row(277, [45, 135, 225, 315, 405, 495], ['Flesh Catalyst', 'Neural Catalyst', 'Adaptive Catalyst', 'Uul-Netol\'s Catalyst', 'Xoph\'s Catalyst', 'Tul\'s Catalyst']),
      ...row(367, [0, 90, 180, 270, 360, 450, 540], ['Esh\'s Catalyst', 'Chayula\'s Catalyst', 'Carapace Catalyst', 'Reaver Catalyst', 'Sibilant Catalyst', 'Skittering Catalyst', 'Necrotic Catalyst']),
      ...row(484, [45, 135, 225, 315, 405, 495], ['Refined Flesh Catalyst', 'Refined Neural Catalyst', 'Refined Adaptive Catalyst', 'Refined Uul-Netol\'s Catalyst', 'Refined Xoph\'s Catalyst', 'Refined Tul\'s Catalyst']),
      ...row(574, [0, 90, 180, 270, 360, 450, 540], ['Refined Esh\'s Catalyst', 'Refined Chayula\'s Catalyst', 'Refined Carapace Catalyst', 'Refined Reaver Catalyst', 'Refined Sibilant Catalyst', 'Refined Skittering Catalyst', 'Refined Necrotic Catalyst'])
    ]
  }
]

export const STASH_LAYOUTS: StashLayout[] = [CURRENCY_LAYOUT, ...OTHER_LAYOUTS]
