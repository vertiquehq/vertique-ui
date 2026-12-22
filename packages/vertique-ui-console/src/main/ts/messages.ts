// English source of the built-in console messages. The build extracts them as the English catalogue and ships them precompiled.

import { defineMessages } from '@vertique/ui-core'

export const consoleMessages = defineMessages({
  bookmark: {
    id: 'console.bookmark',
    defaultMessage: 'bookmark',
    description: 'Search keyword (lower case) that also finds the "save current view" command.'
  },
  breadcrumb: {
    id: 'console.breadcrumb',
    defaultMessage: 'Breadcrumb',
    description: 'Accessible name of the breadcrumb navigation showing where the user is.'
  },
  cancel: {
    id: 'console.cancel',
    defaultMessage: 'Cancel',
    description: 'Button that closes a dialog without making a change.'
  },
  collapse: {
    id: 'console.collapse',
    defaultMessage: 'Collapse navigation',
    description: 'Accessible name of the button that collapses the navigation rail.'
  },
  commandFailed: {
    id: 'console.command.failed',
    defaultMessage: 'That command couldn\'t be completed.',
    description: 'Shown when a command chosen from search could not be run.'
  },
  endedBody: {
    id: 'console.ended.body',
    defaultMessage: 'Sign in again to continue. Nothing from the previous session is shown.',
    description: 'Body of the state shown after the user session ended.'
  },
  endedTitle: {
    id: 'console.ended.title',
    defaultMessage: 'This session has ended',
    description: 'Heading of the state shown after the user session ended.'
  },
  expand: {
    id: 'console.expand',
    defaultMessage: 'Expand navigation',
    description: 'Accessible name of the button that expands the navigation rail.'
  },
  failedBody: {
    id: 'console.failed.body',
    defaultMessage: 'Try again. If it keeps happening, contact your administrator.',
    description: 'Body shown when a view could not be loaded.'
  },
  failedEyebrow: {
    id: 'console.failed.eyebrow',
    defaultMessage: 'Something went wrong',
    description: 'Small label above the heading when a view could not be loaded.'
  },
  failedTitle: {
    id: 'console.failed.title',
    defaultMessage: 'This view couldn\'t be loaded',
    description: 'Heading shown when a view could not be loaded.'
  },
  figureLoaded: {
    id: 'console.figure.loaded',
    defaultMessage: 'loaded',
    description: 'Caption after a number on a summary figure: that many items were loaded so far, all there are.'
  },
  figureLoadedMore: {
    id: 'console.figure.loadedMore',
    defaultMessage: 'loaded, more available',
    description: 'Caption after a number on a summary figure: that many items were loaded and more exist.'
  },
  figureLoading: {
    id: 'console.figure.loading',
    defaultMessage: 'Loading',
    description: 'Caption of a summary figure whose number is still loading.'
  },
  figureTotal: {
    id: 'console.figure.total',
    defaultMessage: 'total',
    description: 'Caption after a number on a summary figure: the number is the complete total.'
  },
  figureUnavailable: {
    id: 'console.figure.unavailable',
    defaultMessage: 'Count unavailable',
    description: 'Caption of a summary figure whose number could not be determined.'
  },
  freshAt: {
    id: 'console.fresh.at',
    defaultMessage: 'Updated {time}',
    description: 'Freshness note on a summary figure. {time} is the date and time of the last update.'
  },
  freshUnknown: {
    id: 'console.fresh.unknown',
    defaultMessage: 'Update time unknown',
    description: 'Freshness note on a summary figure when the update time is not known.'
  },
  go: {
    id: 'console.go',
    defaultMessage: 'Go to {name}',
    description: 'Button or search result that opens a destination. {name} is the name of the destination.'
  },
  kindAction: {
    id: 'console.kind.action',
    defaultMessage: 'Action',
    description: 'Label that marks a search result as an action.'
  },
  kindCommand: {
    id: 'console.kind.command',
    defaultMessage: 'Command',
    description: 'Label that marks a search result as a command.'
  },
  kindDestination: {
    id: 'console.kind.destination',
    defaultMessage: 'Destination',
    description: 'Label that marks a search result as a destination (a page).'
  },
  kindSaved: {
    id: 'console.kind.saved',
    defaultMessage: 'Saved view',
    description: 'Label that marks a search result as a saved view.'
  },
  loadingEyebrow: {
    id: 'console.loading.eyebrow',
    defaultMessage: 'Loading',
    description: 'Small label above the heading while a view loads.'
  },
  loadingTitle: {
    id: 'console.loading.title',
    defaultMessage: 'Loading {name}',
    description: 'Heading shown while a view loads. {name} is the name of the destination.'
  },
  nav: {
    id: 'console.nav',
    defaultMessage: 'Console navigation',
    description: 'Accessible name of the navigation rail.'
  },
  navClose: {
    id: 'console.nav.close',
    defaultMessage: 'Close navigation',
    description: 'Accessible name of the button that closes the navigation on a narrow screen.'
  },
  navOpen: {
    id: 'console.nav.open',
    defaultMessage: 'Open navigation',
    description: 'Accessible name of the button that opens the navigation on a narrow screen.'
  },
  opened: {
    id: 'console.opened',
    defaultMessage: 'Opened {name}',
    description: 'Screen-reader announcement after navigating. {name} is the name of the destination now shown.'
  },
  openSaved: {
    id: 'console.openSaved',
    defaultMessage: 'Open saved view {name}',
    description: 'Search result that opens a saved view. {name} is the name the user gave the view.'
  },
  overview: {
    id: 'console.overview',
    defaultMessage: 'Overview',
    description: 'Name of the overview page, the first entry in the navigation and the home destination.'
  },
  overviewDestinations: {
    id: 'console.overview.destinations',
    defaultMessage: 'Destinations',
    description: 'Heading of the list of destinations on the overview page.'
  },
  overviewFigures: {
    id: 'console.overview.figures',
    defaultMessage: 'Queues and activity',
    description: 'Heading of the summary figures (queues and activity) on the overview page.'
  },
  overviewNoDestinations: {
    id: 'console.overview.noDestinations',
    defaultMessage: 'No destinations are available for this session.',
    description: 'Shown on the overview when the session has access to no destinations.'
  },
  overviewNoFigures: {
    id: 'console.overview.noFigures',
    defaultMessage: 'No summary figures were provided. Open a destination from the navigation, or search to jump to one.',
    description: 'Shown on the overview when the host supplied no summary figures.'
  },
  pin: {
    id: 'console.pin',
    defaultMessage: 'pin',
    description: 'Search keyword (lower case) that also finds the "save current view" command.'
  },
  product: {
    id: 'console.product',
    defaultMessage: 'Console',
    description: 'Name of the console shown in its header and navigation when the host gives no workspace name.'
  },
  refresh: {
    id: 'console.refresh',
    defaultMessage: 'Refresh',
    description: 'Button that refreshes a summary figure.'
  },
  refreshAria: {
    id: 'console.refresh.aria',
    defaultMessage: 'Refresh {name}',
    description: 'Accessible name of the button that refreshes one summary figure. {name} is the name of the figure.'
  },
  removeAria: {
    id: 'console.remove.aria',
    defaultMessage: 'Remove saved view {name}',
    description: 'Accessible name of the button that removes a saved view. {name} is the name of the view.'
  },
  removeConfirm: {
    id: 'console.remove.confirm',
    defaultMessage: 'Remove',
    description: 'Button that confirms removing a saved view.'
  },
  removeDescription: {
    id: 'console.remove.description',
    defaultMessage: 'Removes "{name}" from your saved views. The destination itself is not affected.',
    description: 'Body of the dialog that confirms removing a saved view. {name} is the name of the view.'
  },
  removeDone: {
    id: 'console.remove.done',
    defaultMessage: 'Removed saved view',
    description: 'Screen-reader announcement after a saved view was removed.'
  },
  removeFailed: {
    id: 'console.remove.failed',
    defaultMessage: 'Couldn\'t remove the saved view.',
    description: 'Error shown when a saved view could not be removed.'
  },
  removeTitle: {
    id: 'console.remove.title',
    defaultMessage: 'Remove saved view?',
    description: 'Heading of the dialog that confirms removing a saved view.'
  },
  retry: {
    id: 'console.retry',
    defaultMessage: 'Try again',
    description: 'Button that tries to load the view again.'
  },
  revoked: {
    id: 'console.revoked',
    defaultMessage: 'A destination is no longer available to you.',
    description: 'Screen-reader announcement when a destination the user was on is no longer permitted.'
  },
  saveBody: {
    id: 'console.save.body',
    defaultMessage: 'Saves the destination and its filters. It never saves data, cursors or credentials.',
    description: 'Explanation in the save dialog of what a saved view contains.'
  },
  saveConfirm: {
    id: 'console.save.confirm',
    defaultMessage: 'Save',
    description: 'Button that saves the view.'
  },
  saveDone: {
    id: 'console.save.done',
    defaultMessage: 'Saved view {name}',
    description: 'Screen-reader announcement after a view was saved. {name} is the name of the saved view.'
  },
  saveDuplicate: {
    id: 'console.save.duplicate',
    defaultMessage: 'A saved view with this name already exists.',
    description: 'Error shown when the chosen name is already used by another saved view.'
  },
  saveEmpty: {
    id: 'console.save.empty',
    defaultMessage: 'Enter a name.',
    description: 'Error shown when the name field is empty.'
  },
  saveFailed: {
    id: 'console.save.failed',
    defaultMessage: 'Couldn\'t save this view. Try again.',
    description: 'Error shown when the view could not be saved.'
  },
  saveFull: {
    id: 'console.save.full',
    defaultMessage: 'Remove a saved view before adding another.',
    description: 'Error shown when the user has reached the largest number of saved views.'
  },
  saveName: {
    id: 'console.save.name',
    defaultMessage: 'Name',
    description: 'Label of the field in which the user names the saved view.'
  },
  saveTitle: {
    id: 'console.save.title',
    defaultMessage: 'Save this view',
    description: 'Heading of the dialog that saves the current view.'
  },
  saveTooLong: {
    id: 'console.save.tooLong',
    defaultMessage: 'Use 60 characters or fewer.',
    description: 'Error shown when the name is too long. The limit of 60 characters is fixed.'
  },
  saveCurrent: {
    id: 'console.saveCurrent',
    defaultMessage: 'Save current view',
    description: 'Search command that saves the current destination and its filters as a saved view.'
  },
  saved: {
    id: 'console.saved',
    defaultMessage: 'Saved views',
    description: 'Heading of the list of saved views.'
  },
  savedNone: {
    id: 'console.saved.none',
    defaultMessage: 'None yet. Open a destination, then use Save current view in search. A saved view remembers the destination and its filters only.',
    description: 'Shown when the user has no saved views yet. "Save current view" names a search command and must match its translation.'
  },
  savedUnavailable: {
    id: 'console.saved.unavailable',
    defaultMessage: 'Saved views are unavailable right now.',
    description: 'Shown when the saved views could not be read.'
  },
  searchCount: {
    id: 'console.search.count',
    defaultMessage: '{count, number} results',
    description: 'Screen-reader announcement of the number of search results. {count} is the number of results.'
  },
  searchLabel: {
    id: 'console.search.label',
    defaultMessage: 'Search destinations and commands',
    description: 'Accessible name of the search field.'
  },
  searchMove: {
    id: 'console.search.move',
    defaultMessage: 'to move',
    description: 'Footer hint after the up and down arrow keys, as in "↑ ↓ to move".'
  },
  searchNone: {
    id: 'console.search.none',
    defaultMessage: 'Nothing matches.',
    description: 'Shown when nothing matches the search.'
  },
  searchOpen: {
    id: 'console.search.open',
    defaultMessage: 'Search destinations and commands',
    description: 'Accessible name of the button that opens the search dialog.'
  },
  searchOpenHint: {
    id: 'console.search.open.hint',
    defaultMessage: 'to open',
    description: 'Footer hint after the Enter key, as in "Enter to open".'
  },
  searchPlaceholder: {
    id: 'console.search.placeholder',
    defaultMessage: 'Type to search',
    description: 'Placeholder of the search field.'
  },
  searchResults: {
    id: 'console.search.results',
    defaultMessage: 'Results',
    description: 'Accessible name of the list of search results.'
  },
  searchShort: {
    id: 'console.search.short',
    defaultMessage: 'Search',
    description: 'Short label of the button that opens search, beside the keyboard shortcut.'
  },
  searchTitle: {
    id: 'console.search.title',
    defaultMessage: 'Search',
    description: 'Screen-reader heading of the search dialog.'
  },
  skip: {
    id: 'console.skip',
    defaultMessage: 'Skip to content',
    description: 'Skip link that moves focus to the main content.'
  },
  unavailableBody: {
    id: 'console.unavailable.body',
    defaultMessage: 'It may not be installed, or your access may not include it. Nothing was loaded.',
    description: 'Body shown when the chosen destination is not installed or not permitted.'
  },
  unavailableEyebrow: {
    id: 'console.unavailable.eyebrow',
    defaultMessage: 'Not available',
    description: 'Small label above the heading when a destination is not available.'
  },
  unavailableTitle: {
    id: 'console.unavailable.title',
    defaultMessage: 'This destination isn\'t available',
    description: 'Heading shown when the chosen destination is not installed or not permitted.'
  },
  waitingBody: {
    id: 'console.waiting.body',
    defaultMessage: 'Destinations appear once the host provides a session.',
    description: 'Body shown while the console waits for the host to provide a session.'
  },
  waitingEyebrow: {
    id: 'console.waiting.eyebrow',
    defaultMessage: 'Waiting',
    description: 'Small label above the heading while the console waits for a session.'
  },
  waitingTitle: {
    id: 'console.waiting.title',
    defaultMessage: 'Waiting for a session',
    description: 'Heading shown while the console waits for the host to provide a session.'
  }
})
