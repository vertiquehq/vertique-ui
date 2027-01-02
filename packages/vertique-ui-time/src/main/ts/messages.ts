import { defineMessages } from '@vertique/ui-core'

export const timeMessages = defineMessages({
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
