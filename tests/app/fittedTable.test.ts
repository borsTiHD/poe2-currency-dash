import { computed, nextTick, ref, toValue, watch } from 'vue'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { TableFit } from '~/utils/tableColumns'

type Id = 'name' | 'price' | 'volume'
interface Row { name: string, price: number, volume?: number }

const FIT: TableFit<Id> = { widths: { name: 100, price: 100, volume: 100 }, dropOrder: ['volume'] }
const ROWS: Row[] = [{ name: 'B', price: 1, volume: 30 }, { name: 'A', price: 3 }, { name: 'C', price: 2, volume: 10 }]

let fittedTable: typeof import('~/composables/useFittedTable')

beforeAll(async () => {
  for (const [name, value] of Object.entries({ computed, ref, toValue, watch })) vi.stubGlobal(name, value)
  fittedTable = await import('~/composables/useFittedTable')
})

function setup() {
  const { fittedColumnHelper, useFittedTable } = fittedTable
  const helper = fittedColumnHelper<Row>()
  const rows = ref([...ROWS])
  const width = ref(0)
  const chosen = ref<Id[]>(['name', 'price', 'volume'])
  const page = ref(1)
  const pageSize = ref(2)
  const result = useFittedTable<Row, Id>({
    rows,
    rowId: row => row.name,
    columns: helper.columns([
      helper.accessor('name', { sortFn: 'alphanumeric' }),
      helper.accessor('price', { sortFn: 'basic' }),
      helper.accessor('volume', { sortFn: 'basic', sortUndefined: 'last' })
    ]),
    columnIds: ['name', 'price', 'volume'],
    chosen,
    width,
    fit: FIT,
    defaultSorting: [{ id: 'volume', desc: true }],
    fallbackSorting: [{ id: 'volume', desc: true }, { id: 'price', desc: true }],
    paging: { page, pageSize }
  })
  const names = () => result.pageRows.value.map(row => row.original.name)
  const toggle = (id: Id) => result.table.getColumn(id)!.toggleSorting()
  return { ...result, rows, width, chosen, page, pageSize, names, toggle }
}

describe('useFittedTable', () => {
  it('sorts by default and shows one page', () => {
    const table = setup()
    expect(table.total.value).toBe(3)
    expect(table.names()).toEqual(['B', 'C'])
    table.page.value = 2
    expect(table.names()).toEqual(['A'])
  })

  it('goes back to the first page when the sorting changes', async () => {
    const table = setup()
    table.page.value = 2
    table.toggle('price')
    await nextTick()
    expect(table.sorting.value).toEqual([{ id: 'price', desc: true }])
    expect(table.page.value).toBe(1)
    expect(table.names()).toEqual(['A', 'C'])
  })

  it('leaves out columns that do not fit and sorts by a visible one', async () => {
    const table = setup()
    table.width.value = 250
    await nextTick()
    expect(table.droppedColumns.value).toEqual(['volume'])
    expect(table.compact.value).toBe(false)
    expect(table.table.getAllLeafColumns().map(column => column.id)).toEqual(['name', 'price'])
    expect(table.sorting.value).toEqual([{ id: 'price', desc: true }])
    table.width.value = 150
    expect(table.compact.value).toBe(true)
  })

  it('falls back to the name when every sorted column is hidden', async () => {
    const table = setup()
    table.chosen.value = ['name']
    await nextTick()
    expect(table.sorting.value).toEqual([{ id: 'name', desc: false }])
    expect(table.names()).toEqual(['A', 'B'])
  })

  it('moves to the last page when rows disappear', async () => {
    const table = setup()
    table.page.value = 2
    table.rows.value = ROWS.slice(0, 1)
    await nextTick()
    expect(table.page.value).toBe(1)
    expect(table.names()).toEqual(['B'])
  })
})
