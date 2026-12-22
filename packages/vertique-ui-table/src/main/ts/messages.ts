// English source of the built-in table messages. The build extracts them as the English catalogue and ships them precompiled.

import { defineMessages } from '@vertique/ui-core'

export const tableMessages = defineMessages({
  columnsLegend: {
    id: 'table.columns.legend',
    defaultMessage: 'Columns shown in the table',
    description: 'Screen-reader heading of the group of checkboxes that choose the visible columns.'
  },
  columnsSummary: {
    id: 'table.columns.summary',
    defaultMessage: 'Columns',
    description: 'Label of the control that opens the list of columns the user can show or hide.'
  },
  empty: {
    id: 'table.empty',
    defaultMessage: 'There is nothing to show.',
    description: 'Shown instead of the rows when a table has no rows to display.'
  },
  filtersAny: {
    id: 'table.filters.any',
    defaultMessage: 'Any',
    description: 'First option of a filter drop-down that applies no restriction.'
  },
  filtersApply: {
    id: 'table.filters.apply',
    defaultMessage: 'Apply filters',
    description: 'Button that applies the filter values to the table.'
  },
  filtersClear: {
    id: 'table.filters.clear',
    defaultMessage: 'Clear filters',
    description: 'Button that clears all filter values.'
  },
  filtersLabel: {
    id: 'table.filters.label',
    defaultMessage: 'Filter {table}',
    description: 'Accessible name of the filter form. {table} is the name of the table.'
  },
  pagerCount: {
    id: 'table.pager.count',
    defaultMessage: '{count, number} rows shown',
    description: 'Status text above the table. {count} is the number of rows currently shown.'
  },
  pagerLabel: {
    id: 'table.pager.label',
    defaultMessage: 'Pages of {table}',
    description: 'Accessible name of the paging navigation. {table} is the name of the table.'
  },
  pagerNext: {
    id: 'table.pager.next',
    defaultMessage: 'Next',
    description: 'Button that shows the next page of rows.'
  },
  pagerPrevious: {
    id: 'table.pager.previous',
    defaultMessage: 'Previous',
    description: 'Button that shows the previous page of rows.'
  },
  region: {
    id: 'table.region',
    defaultMessage: '{table}, scrollable',
    description: 'Accessible name of the scrollable table area. {table} is the name of the table.'
  }
})
