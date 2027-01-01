import { defineMessages } from '@vertique/ui-core'

export const timeMessages = defineMessages({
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
