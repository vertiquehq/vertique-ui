// English source of the built-in forms messages. The build extracts them as the English catalogue and ships them precompiled.

import { defineMessages } from '@vertique/ui-core'

export const formsMessages = defineMessages({
  filterFailure: {
    id: 'forms.filter.failure',
    defaultMessage: 'The filters could not be validated. Check the filters and try again.',
    description: 'Filter summary when a validation failure cannot be attached to a control.'
  },
  filterSummary: {
    id: 'forms.filter.summary',
    defaultMessage: '{label}: {message}',
    description: 'Linked filter summary entry. The label names the control and the message describes the problem.'
  },
  blocked: {
    id: 'forms.blocked',
    defaultMessage: 'Some existing values cannot be edited here, so this form cannot be submitted.',
    description: 'Item in the form summary: some values already stored cannot be edited here, so submitting is blocked.'
  },
  choose: {
    id: 'forms.choose',
    defaultMessage: 'Choose a value',
    description: 'First, empty option of a drop-down list asking the user to pick one of the values.'
  },
  discardCancel: {
    id: 'forms.discard.cancel',
    defaultMessage: 'Keep editing',
    description: 'Button in the discard dialog that returns to editing.'
  },
  discardConfirm: {
    id: 'forms.discard.confirm',
    defaultMessage: 'Discard',
    description: 'Button in the discard dialog that throws the entered values away.'
  },
  discardDescription: {
    id: 'forms.discard.description',
    defaultMessage: 'Changing this permanently discards the values you have entered.',
    description: 'Body of the discard confirmation dialog.'
  },
  discardTitle: {
    id: 'forms.discard.title',
    defaultMessage: 'Discard what you entered?',
    description: 'Heading of the confirmation dialog shown when a change would throw away what the user entered.'
  },
  errorAmbiguousNumber: {
    id: 'forms.error.ambiguousNumber',
    defaultMessage: 'Use the decimal separator of the current language and no thousands separators.',
    description: 'Validation message shown under a form field when a typed number could be read two ways, for example because of a separator. Asks for the separator of the current language.'
  },
  errorEnum: {
    id: 'forms.error.enum',
    defaultMessage: 'Choose one of the listed values.',
    description: 'Validation message shown under a form field when the value is not one of the listed choices.'
  },
  errorFormat: {
    id: 'forms.error.format',
    defaultMessage: 'The value is not in the expected format.',
    description: 'Validation message shown under a form field when a text is not in the format the field expects and the format is unknown.'
  },
  errorFormatDate: {
    id: 'forms.error.format.date',
    defaultMessage: 'Enter a date as year-month-day, for example 2026-12-31.',
    description: 'Validation message shown under a form field when a date is not in year-month-day form. The example date is shown as typed and is not translated.'
  },
  errorFormatDateTime: {
    id: 'forms.error.format.dateTime',
    defaultMessage: 'Enter a date and time with a zone, for example 2026-12-31T09:30:00Z.',
    description: 'Validation message shown under a form field when a date and time is not valid. The example timestamp is in ISO 8601 form and is not translated.'
  },
  errorFormatDecimal: {
    id: 'forms.error.format.decimal',
    defaultMessage: 'Enter a decimal number.',
    description: 'Validation message shown under a form field when a decimal number is not valid.'
  },
  errorFormatEmail: {
    id: 'forms.error.format.email',
    defaultMessage: 'Enter a valid email address.',
    description: 'Validation message shown under a form field when an email address is not valid.'
  },
  errorFormatUri: {
    id: 'forms.error.format.uri',
    defaultMessage: 'Enter a valid web address.',
    description: 'Validation message shown under a form field when a web address is not valid.'
  },
  errorFormatUuid: {
    id: 'forms.error.format.uuid',
    defaultMessage: 'Enter a valid identifier.',
    description: 'Validation message shown under a form field when an identifier (UUID) is not valid.'
  },
  errorInvalid: {
    id: 'forms.error.invalid',
    defaultMessage: 'This value is not valid.',
    description: 'Validation message shown under a form field when a value is wrong for a reason the form cannot name.'
  },
  errorItems: {
    id: 'forms.error.items',
    defaultMessage: 'The number of items is not allowed.',
    description: 'Validation message shown under a form field when a list has too few or too many items and the limit is unknown.'
  },
  errorLength: {
    id: 'forms.error.length',
    defaultMessage: 'The text length is not allowed.',
    description: 'Validation message shown under a form field when a text or its length is outside the allowed limits and the limit is unknown.'
  },
  errorMaximumExclusive: {
    id: 'forms.error.maximum.exclusive',
    defaultMessage: 'Enter a value less than {value}.',
    description: 'Validation message shown under a form field when a number is not below its exclusive maximum. {value} is the bound, already formatted.'
  },
  errorMaximumInclusive: {
    id: 'forms.error.maximum.inclusive',
    defaultMessage: 'Enter {value} or less.',
    description: 'Validation message shown under a form field when a number is above its maximum. {value} is the largest allowed number, already formatted.'
  },
  errorMaxItems: {
    id: 'forms.error.maxItems',
    defaultMessage: 'Use at most {value, number} items.',
    description: 'Validation message shown under a form field when a list has too many items. {value} is the maximum number of items.'
  },
  errorMaxLength: {
    id: 'forms.error.maxLength',
    defaultMessage: 'Use at most {value, number} characters.',
    description: 'Validation message shown under a form field when a text is too long. {value} is the maximum number of characters.'
  },
  errorMinimumExclusive: {
    id: 'forms.error.minimum.exclusive',
    defaultMessage: 'Enter a value greater than {value}.',
    description: 'Validation message shown under a form field when a number is not above its exclusive minimum. {value} is the bound, already formatted.'
  },
  errorMinimumInclusive: {
    id: 'forms.error.minimum.inclusive',
    defaultMessage: 'Enter {value} or more.',
    description: 'Validation message shown under a form field when a number is below its minimum. {value} is the smallest allowed number, already formatted.'
  },
  errorMinItems: {
    id: 'forms.error.minItems',
    defaultMessage: 'Add at least {value, number} items.',
    description: 'Validation message shown under a form field when a list has too few items. {value} is the minimum number of items.'
  },
  errorMinLength: {
    id: 'forms.error.minLength',
    defaultMessage: 'Use at least {value, number} characters.',
    description: 'Validation message shown under a form field when a text is too short. {value} is the minimum number of characters.'
  },
  errorNotANumber: {
    id: 'forms.error.notANumber',
    defaultMessage: 'Enter digits with at most one decimal separator.',
    description: 'Validation message shown under a form field when typed digits cannot be read as a number.'
  },
  errorNotInteger: {
    id: 'forms.error.notInteger',
    defaultMessage: 'Enter a whole number without decimals.',
    description: 'Validation message shown under a form field when a whole number was expected but decimals were typed.'
  },
  errorPattern: {
    id: 'forms.error.pattern',
    defaultMessage: 'The value does not match the required form.',
    description: 'Validation message shown under a form field when a text does not match the pattern the field requires.'
  },
  errorRange: {
    id: 'forms.error.range',
    defaultMessage: 'This value is outside the allowed range.',
    description: 'Validation message shown under a form field when a number is outside its allowed range and the limit is unknown.'
  },
  errorRequired: {
    id: 'forms.error.required',
    defaultMessage: 'This value is required.',
    description: 'Validation message shown under a form field when a required field is empty.'
  },
  errorTypeArray: {
    id: 'forms.error.type.array',
    defaultMessage: 'Provide a list of values.',
    description: 'Validation message shown under a form field when a list of values was expected.'
  },
  errorTypeBoolean: {
    id: 'forms.error.type.boolean',
    defaultMessage: 'Choose true or false.',
    description: 'Validation message shown under a form field when a true or false choice was expected.'
  },
  errorTypeInteger: {
    id: 'forms.error.type.integer',
    defaultMessage: 'Enter a whole number.',
    description: 'Validation message shown under a form field when a whole number was expected.'
  },
  errorTypeNumber: {
    id: 'forms.error.type.number',
    defaultMessage: 'Enter a number.',
    description: 'Validation message shown under a form field when a number was expected.'
  },
  errorTypeObject: {
    id: 'forms.error.type.object',
    defaultMessage: 'Provide an object.',
    description: 'Validation message shown under a form field when a structured value (an object) was expected.'
  },
  errorTypeString: {
    id: 'forms.error.type.string',
    defaultMessage: 'Enter text.',
    description: 'Validation message shown under a form field when a text was expected.'
  },
  errorUniqueItems: {
    id: 'forms.error.uniqueItems',
    defaultMessage: 'Each item must be different.',
    description: 'Validation message shown under a form field when a list contains the same item twice.'
  },
  errorUnsafeNumber: {
    id: 'forms.error.unsafeNumber',
    defaultMessage: 'This number is too large or too precise to enter exactly here.',
    description: 'Validation message shown under a form field when a number is too large or too precise to be kept exactly.'
  },
  errorUnsupported: {
    id: 'forms.error.unsupported',
    defaultMessage: 'This value cannot be edited here.',
    description: 'Shown in place of a field that the form cannot edit, and as its error text.'
  },
  calendarUnavailable: {
    id: 'forms.time.unavailable',
    defaultMessage: 'Calendar editing is unavailable in this browser.',
    description: 'Explains why date fields use native or raw ISO input.'
  },
  changedZone: {
    id: 'forms.time.changedZone',
    defaultMessage: 'Time shown in {zone}.',
    description: 'The date-time field now displays the same instant in a new time zone.'
  },
  wallTime: {
    id: 'forms.time.wall',
    defaultMessage: 'Enter YYYY-MM-DDTHH:mm in {zone}. Seconds are optional.',
    description: 'Local date and time entry example with the current time zone.'
  },
  chooseDate: {
    id: 'forms.time.choose',
    defaultMessage: 'Choose date for {label}',
    description: 'Opens a calendar for a specific field.'
  },
  calendarError: {
    id: 'forms.time.failed',
    defaultMessage: 'The calendar could not load. Type the date or reload the page.',
    description: 'A generated date editor failed to open the calendar.'
  },
  calendarLoading: {
    id: 'forms.time.loading',
    defaultMessage: 'Loading calendar…',
    description: 'Progress while opening a generated date editor.'
  },
  adjustedTime: {
    id: 'forms.time.adjusted',
    defaultMessage: 'Adjusted to {value} because the local time does not exist.',
    description: 'An input time fell in a gap in the current time zone.'
  },
  helpDateTime: {
    id: 'forms.help.dateTime',
    defaultMessage: 'Use year-month-day, T, then time with a zone, for example 2026-12-31T09:30:00Z.',
    description: 'Help text under a date and time field. The example is an ISO 8601 timestamp and stays as written.'
  },
  helpMax: {
    id: 'forms.help.max',
    defaultMessage: 'Maximum: {max}.',
    description: 'Help text under a number field. {max} is the largest allowed number, already formatted.'
  },
  helpMaxLength: {
    id: 'forms.help.maxLength',
    defaultMessage: 'Up to {max, number} characters.',
    description: 'Help text under a text field. {max} is the largest number of characters allowed.'
  },
  helpMin: {
    id: 'forms.help.min',
    defaultMessage: 'Minimum: {min}.',
    description: 'Help text under a number field. {min} is the smallest allowed number, already formatted.'
  },
  helpRange: {
    id: 'forms.help.range',
    defaultMessage: 'Allowed range: {min} to {max}.',
    description: 'Help text under a number field. {min} and {max} are the allowed limits, already formatted.'
  },
  item: {
    id: 'forms.item',
    defaultMessage: 'Item {number, number}',
    description: 'Default name of a list row, for example "Item 3". {number} is the position of the row, starting at 1.'
  },
  locked: {
    id: 'forms.locked',
    defaultMessage: 'This existing value cannot be edited exactly here.',
    description: 'Note on a field whose stored value cannot be edited exactly in this form.'
  },
  modeAbsent: {
    id: 'forms.mode.absent',
    defaultMessage: 'Not provided',
    description: 'Option for an optional field: leave the value out of the request.'
  },
  modeLabel: {
    id: 'forms.mode.label',
    defaultMessage: '{label}: how to provide this value',
    description: 'Accessible name of the control that chooses how to provide an optional value. {label} is the name of the field.'
  },
  modeNull: {
    id: 'forms.mode.null',
    defaultMessage: 'No value (null)',
    description: 'Option for an optional field: send an explicit empty value (null).'
  },
  modeValue: {
    id: 'forms.mode.value',
    defaultMessage: 'Enter a value',
    description: 'Option for an optional field: enter a value.'
  },
  no: {
    id: 'forms.no',
    defaultMessage: 'No',
    description: 'Display of a false value in a form.'
  },
  noInput: {
    id: 'forms.noInput',
    defaultMessage: 'This needs no further input.',
    description: 'Notice shown when an action needs no input from the user.'
  },
  noItems: {
    id: 'forms.noItems',
    defaultMessage: 'No items yet.',
    description: 'Shown in place of an empty list of items in a form.'
  },
  placeholderDateTime: {
    id: 'forms.placeholder.dateTime',
    defaultMessage: '2026-12-31T09:30:00Z',
    description: 'Placeholder example in an empty date and time field. An ISO 8601 timestamp; keep the format.'
  },
  rawEmpty: {
    id: 'forms.rawEmpty',
    defaultMessage: 'Complete the form before continuing.',
    description: 'Item in the form summary when the user tries to continue with an empty free-form editor.'
  },
  rowAdd: {
    id: 'forms.row.add',
    defaultMessage: 'Add {label}',
    description: 'Button that adds a row to a list. {label} is the name of the list.'
  },
  rowDown: {
    id: 'forms.row.down',
    defaultMessage: 'Move {name} down',
    description: 'Accessible name of the button that moves a list row down. {name} is the name of the row.'
  },
  rowLimit: {
    id: 'forms.row.limit',
    defaultMessage: 'At most {count, number} items can be entered here.',
    description: 'Note shown when a list is full. {count} is the largest number of items allowed.'
  },
  rowName: {
    id: 'forms.row.name',
    defaultMessage: '{label} {number, number}',
    description: 'Name of one list row, used in accessible names, for example "Address 2". {label} is the name of the list and {number} the position of the row, starting at 1.'
  },
  rowRemove: {
    id: 'forms.row.remove',
    defaultMessage: 'Remove {name}',
    description: 'Accessible name of the button that removes a list row. {name} is the name of the row.'
  },
  rowUp: {
    id: 'forms.row.up',
    defaultMessage: 'Move {name} up',
    description: 'Accessible name of the button that moves a list row up. {name} is the name of the row.'
  },
  summary: {
    id: 'forms.summary',
    defaultMessage: 'Check these values before continuing',
    description: 'Heading of the summary of problems at the top of a form.'
  },
  supplied: {
    id: 'forms.supplied',
    defaultMessage: 'Some of these values are supplied by the application and cannot be changed here.',
    description: 'Item in the form summary: some values are filled in by the application and are read-only.'
  },
  unknown: {
    id: 'forms.unknown',
    defaultMessage: 'The input for this is not described, so it cannot be completed here.',
    description: 'Notice shown instead of a form when an action needs input but the server did not describe it.'
  },
  unsupported: {
    id: 'forms.unsupported',
    defaultMessage: 'This input cannot be generated safely, so it cannot be completed here.',
    description: 'Notice shown instead of a form when the described input cannot be turned into a safe form.'
  },
  unsupportedConflict: {
    id: 'forms.unsupported.conflict',
    defaultMessage: 'The rules for a value contradict each other.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when rules in the schema contradict each other.'
  },
  unsupportedCycle: {
    id: 'forms.unsupported.cycle',
    defaultMessage: 'The description repeats itself without end.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the schema refers back to itself without end.'
  },
  unsupportedDepth: {
    id: 'forms.unsupported.depth',
    defaultMessage: 'The input is nested too deeply.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the input is nested too deeply.'
  },
  unsupportedDialect: {
    id: 'forms.unsupported.dialect',
    defaultMessage: 'The description of this input uses an unsupported schema version.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the schema uses an unsupported version of the schema language.'
  },
  unsupportedEnum: {
    id: 'forms.unsupported.enum',
    defaultMessage: 'A list of allowed values cannot be used.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the list of allowed values cannot be used.'
  },
  unsupportedFalseSchema: {
    id: 'forms.unsupported.falseSchema',
    defaultMessage: 'A value is declared as never allowed.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when a value is declared as never allowed.'
  },
  unsupportedFreeform: {
    id: 'forms.unsupported.freeform',
    defaultMessage: 'A value is a free-form object, which cannot be edited generically.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when a value is a free-form object without declared properties.'
  },
  unsupportedKeyword: {
    id: 'forms.unsupported.keyword',
    defaultMessage: 'The description uses a rule that cannot be edited generically.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the schema uses a keyword the form does not support.'
  },
  unsupportedLimit: {
    id: 'forms.unsupported.limit',
    defaultMessage: 'The input has more fields than can be shown safely.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the input has more fields than the form shows.'
  },
  unsupportedNumeric: {
    id: 'forms.unsupported.numeric',
    defaultMessage: 'A numeric rule cannot be represented exactly.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when a numeric rule cannot be kept exactly.'
  },
  unsupportedPattern: {
    id: 'forms.unsupported.pattern',
    defaultMessage: 'A pattern rule cannot be checked safely here.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when a pattern rule cannot be checked safely.'
  },
  unsupportedRefHops: {
    id: 'forms.unsupported.refHops',
    defaultMessage: 'The description chains too many references.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the schema chains too many references.'
  },
  unsupportedRemoteRef: {
    id: 'forms.unsupported.remoteRef',
    defaultMessage: 'The description refers to an external document, which is never loaded.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the schema refers to a document outside itself.'
  },
  unsupportedRoot: {
    id: 'forms.unsupported.root',
    defaultMessage: 'This input is not described as a set of named values.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the schema is not an object with named properties.'
  },
  unsupportedTooLarge: {
    id: 'forms.unsupported.tooLarge',
    defaultMessage: 'The description of this input is too large to show safely.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the schema describing the input is too large.'
  },
  unsupportedType: {
    id: 'forms.unsupported.type',
    defaultMessage: 'A value has no usable type.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when a value has no usable type.'
  },
  unsupportedUnion: {
    id: 'forms.unsupported.union',
    defaultMessage: 'A value can take several different shapes, which cannot be edited generically.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when a value may take several shapes (a union type).'
  },
  unsupportedUnresolvedRef: {
    id: 'forms.unsupported.unresolvedRef',
    defaultMessage: 'The description refers to a definition that does not exist.',
    description: 'Explains why a form input cannot be generated or edited; shown in a notice when the schema refers to a definition that is missing.'
  },
  yes: {
    id: 'forms.yes',
    defaultMessage: 'Yes',
    description: 'Display of a true value in a form.'
  }
})
