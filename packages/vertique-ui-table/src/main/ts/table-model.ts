// Private table model. @tanstack/lit-table owns two things here: which columns are shown and the
// identity and order of the rows. It does not sort, filter or page: the server does, and the rows come
// out in the order they went in. Nothing from the library leaves this module, so the element, its
// events and its public types stay free of it.

import { columnVisibilityFeature, createColumnHelper, TableController, tableFeatures } from '@tanstack/lit-table'
import type { ReactiveControllerHost } from 'lit'

/** One column of a table model. A column marked `alwaysShown` can never be hidden. */
export interface ModelColumn<Id extends string = string> {
  readonly id: Id
  readonly alwaysShown?: boolean
}

/** One row as a view renders it: the row's identity, its data, and the ids of the cells to draw, in order. */
export interface ModelRow<Row, Id extends string = string> {
  /** The identity the model was given for the row, exactly as returned. The key of the row for its whole life. */
  readonly id: string
  readonly item: Row
  readonly cells: readonly Id[]
}

export interface TableView<Row, Id extends string = string> {
  /** The shown columns in table order, for the header row. */
  readonly columns: readonly Id[]
  /** The rows in the order of the input: the model never sorts, filters or slices. */
  readonly rows: readonly ModelRow<Row, Id>[]
}

export interface TableModelOptions<Row, Id extends string> {
  /** Every column in table order. */
  readonly columns: readonly ModelColumn<Id>[]
  /** The columns that may be hidden and are shown until the person changes them. Unknown ids are ignored. */
  readonly shown: Iterable<Id>
  /** The stable identity of a row. */
  readonly rowId: (row: Row) => string
}

const features = tableFeatures({ columnVisibilityFeature })

/** A controller the host drives through its update cycle. */
export interface TableHostController {
  hostConnected?(): void
  hostDisconnected?(): void
  hostUpdate?(): void
  hostUpdated?(): void
}

/** The reactive host the model asks to render again when the column choice changes: a custom element that renders on request. */
export interface TableHost {
  addController(controller: TableHostController): void
  removeController(controller: TableHostController): void
  requestUpdate(): void
  readonly updateComplete: Promise<boolean>
}

/**
 * Column visibility and row identity for one table. The model keeps the visibility between calls to
 * `view`; the rows always follow the data it is given.
 */
export class TableModel<Row extends Record<string, any>, Id extends string = string> {
  readonly #controller: TableController<typeof features, Row>
  #columnDefs!: Parameters<TableController<typeof features, Row>['table']>[0]['columns']
  #fixed!: ReadonlySet<Id>
  #initial!: Record<string, boolean>
  #rowId!: (row: Row) => string
  #order!: readonly Id[]
  #table: ReturnType<TableController<typeof features, Row>['table']> | undefined

  constructor(host: TableHost, options: TableModelOptions<Row, Id>) {
    this.#controller = new TableController<typeof features, Row>(host as ReactiveControllerHost)
    this.#apply(options)
  }

  /**
   * Replaces the columns and the initial choice, for a host that changes its column definitions. The
   * choice the person made on the old columns is dropped. Call it before a render, never during one.
   */
  reconfigure(options: TableModelOptions<Row, Id>): void {
    this.#apply(options)
    this.#table?.setColumnVisibility(this.#initial)
  }

  /** Builds the view for one render. */
  view(items: readonly Row[]): TableView<Row, Id> {
    const table = this.#controller.table({
      features,
      columns: this.#columnDefs,
      data: items as Row[],
      getRowId: this.#rowId,
      initialState: { columnVisibility: this.#initial }
    })
    this.#table = table
    return {
      columns: table.getVisibleLeafColumns().map((column) => column.id as Id),
      rows: table.getRowModel().rows.map((row) => ({
        id: row.id,
        item: row.original,
        cells: row.getVisibleCells().map((cell) => cell.column.id as Id)
      }))
    }
  }

  /** Whether the column is shown. Before the first render this is the initial choice. */
  isShown(id: Id): boolean {
    return this.#table?.getColumn(id)?.getIsVisible() ?? this.#initial[id] === true
  }

  /** Whether the person may hide the column. */
  canHide(id: Id): boolean {
    return this.#initial[id] !== undefined && !this.#fixed.has(id)
  }

  /** Shows or hides one column that may be hidden. The host renders again. */
  setShown(id: Id, shown: boolean): void {
    const column = this.#table?.getColumn(id)
    if (column?.getCanHide()) {
      column.toggleVisibility(shown)
    }
  }

  /** The ids of the shown columns in table order. */
  shownIds(): readonly Id[] {
    return this.#order.filter((id) => this.isShown(id))
  }

  #apply(options: TableModelOptions<Row, Id>): void {
    const helper = createColumnHelper<typeof features, Row>()
    const fixed = new Set<Id>(options.columns.filter((column) => column.alwaysShown === true).map((column) => column.id))
    const chosen = new Set<string>(options.shown)
    this.#fixed = fixed
    this.#order = options.columns.map((column) => column.id)
    this.#rowId = options.rowId
    this.#columnDefs = helper.columns(options.columns.map((column) => helper.display({ id: column.id, enableHiding: !fixed.has(column.id) })))
    this.#initial = Object.fromEntries(this.#order.map((id) => [id, fixed.has(id) || chosen.has(id)]))
  }
}
