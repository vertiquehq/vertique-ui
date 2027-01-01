import { defineMessages } from '@vertique/ui-core'

export const timeMessages = defineMessages({
  '15m': {
    id: 'time.picker.15m', defaultMessage: 'Last 15 minutes',
    description: 'Time range picker 15m choice.'
  },
  '1h': {
    id: 'time.picker.1h', defaultMessage: 'Last hour',
    description: 'Time range picker 1h choice.'
  },
  '24h': {
    id: 'time.picker.24h', defaultMessage: 'Last 24 hours',
    description: 'Time range picker 24h choice.'
  },
  '7d': {
    id: 'time.picker.7d', defaultMessage: 'Last 7 days',
    description: 'Time range picker 7d choice.'
  },
  'today': {
    id: 'time.picker.today', defaultMessage: 'Today',
    description: 'Time range picker today choice.'
  },
  'yesterday': {
    id: 'time.picker.yesterday', defaultMessage: 'Yesterday',
    description: 'Time range picker yesterday choice.'
  },
  'week': {
    id: 'time.picker.week', defaultMessage: 'This week',
    description: 'Time range picker week choice.'
  },
  'lastWeek': {
    id: 'time.picker.lastWeek', defaultMessage: 'Last week',
    description: 'Time range picker lastWeek choice.'
  },
  'month': {
    id: 'time.picker.month', defaultMessage: 'This month',
    description: 'Time range picker month choice.'
  },
  'lastMonth': {
    id: 'time.picker.lastMonth', defaultMessage: 'Last month',
    description: 'Time range picker lastMonth choice.'
  },
  'year': {
    id: 'time.picker.year', defaultMessage: 'This year',
    description: 'Time range picker year choice.'
  },
  'any': {
    id: 'time.picker.any', defaultMessage: 'Any time',
    description: 'Time range picker any choice.'
  },
  'custom': {
    id: 'time.picker.custom', defaultMessage: 'Custom',
    description: 'Time range picker custom choice.'
  },
  'title': {
    id: 'time.picker.title', defaultMessage: 'Time range',
    description: 'Time range picker title label or feedback.'
  },
  'field': {
    id: 'time.picker.field', defaultMessage: 'Time field',
    description: 'Time range picker field label or feedback.'
  },
  'zone': {
    id: 'time.picker.zone', defaultMessage: 'Time zone',
    description: 'Time range picker zone label or feedback.'
  },
  'apply': {
    id: 'time.picker.apply', defaultMessage: 'Apply',
    description: 'Time range picker apply label or feedback.'
  },
  'cancel': {
    id: 'time.picker.cancel', defaultMessage: 'Cancel',
    description: 'Time range picker cancel label or feedback.'
  },
  'startDate': {
    id: 'time.picker.startDate', defaultMessage: 'Start date',
    description: 'Time range picker startDate label or feedback.'
  },
  'startTime': {
    id: 'time.picker.startTime', defaultMessage: 'Start time',
    description: 'Time range picker startTime label or feedback.'
  },
  'endDate': {
    id: 'time.picker.endDate', defaultMessage: 'End date',
    description: 'Time range picker endDate label or feedback.'
  },
  'endTime': {
    id: 'time.picker.endTime', defaultMessage: 'End time',
    description: 'Time range picker endTime label or feedback.'
  },
  'hint': {
    id: 'time.picker.hint', defaultMessage: 'Use YYYY-MM-DD and optional HH:mm with seconds and up to six decimal places. An end date includes that day. An end time is exclusive.',
    description: 'Time range picker hint label or feedback.'
  },
  'limited': {
    id: 'time.picker.limited', defaultMessage: 'A fixed restriction limits this range.',
    description: 'Time range picker limited label or feedback.'
  },
  'since': {
    id: 'time.picker.since', defaultMessage: 'Since {from}',
    description: 'Time range picker since label or feedback.'
  },
  'before': {
    id: 'time.picker.before', defaultMessage: 'Before {before}',
    description: 'Time range picker before label or feedback.'
  },
  'interval': {
    id: 'time.picker.interval', defaultMessage: '{from} to {before} (exclusive)',
    description: 'Time range picker interval label or feedback.'
  },
  'invalid': {
    id: 'time.picker.invalid', defaultMessage: 'Check the dates, time limits and order of the range.',
    description: 'Time range picker invalid label or feedback.'
  },
  'pending': {
    id: 'time.picker.pending', defaultMessage: 'Apply or cancel the custom range first.',
    description: 'Time range picker pending label or feedback.'
  },
  choose: {
    id: 'time.choose', defaultMessage: 'Choose date for {label}',
    description: 'Button opening a calendar for a labelled field.'
  },
  loading: {
    id: 'time.loading', defaultMessage: 'Loading calendar…',
    description: 'Progress while fetching the calendar.'
  },
  failed: {
    id: 'time.failed', defaultMessage: 'The calendar could not load. Type the date or reload the page.',
    description: 'Recovery after a calendar download failed.'
  },
  reload: {
    id: 'time.reload', defaultMessage: 'Reload page',
    description: 'Action to recover from a cached calendar failure.'
  },
  required: {
    id: 'time.required', defaultMessage: 'This value is required.',
    description: 'Required date field left empty.'
  },
  date: {
    id: 'time.date', defaultMessage: 'Enter a date as YYYY-MM-DD.',
    description: 'Plain date entry format and validation message.'
  },
  dateTime: {
    id: 'time.dateTime', defaultMessage: 'Enter a date and time as YYYY-MM-DDTHH:mm in {zone}. Seconds are optional.',
    description: 'Local date and time format, including the time zone used.'
  },
  adjusted: {
    id: 'time.adjusted', defaultMessage: 'Adjusted to {value} because the local time does not exist.',
    description: 'A clock change skipped the entered local time.'
  },
  changedZone: {
    id: 'time.changedZone', defaultMessage: 'Time shown in {zone}.',
    description: 'An existing instant has been displayed in a different time zone.'
  },
  previous: {
    id: 'time.calendar.previous', defaultMessage: 'Previous month',
    description: 'Accessible name of the calendar button for the preceding month.'
  },
  next: {
    id: 'time.calendar.next', defaultMessage: 'Next month',
    description: 'Accessible name of the calendar button for the following month.'
  },
  start: {
    id: 'time.calendar.start', defaultMessage: '{date}, start',
    description: 'Accessible date label for the first day of a range.'
  },
  end: {
    id: 'time.calendar.end', defaultMessage: '{date}, end',
    description: 'Accessible date label for the last day of a range.'
  },
  chooseEnd: {
    id: 'time.calendar.chooseEnd', defaultMessage: 'Start selected, choose end',
    description: 'Announcement after the first activation during range selection.'
  },
  unavailable: {
    id: 'time.unavailable', defaultMessage: 'Calendar editing is unavailable in this browser.',
    description: 'Explains why civil dates cannot be edited when time support is missing.'
  },
  configuration: {
    id: 'time.configuration', defaultMessage: 'Check the date and time settings.',
    description: 'Invalid host settings prevent date selection.'
  }
})
