// English source of the example shop's messages. `defineMessages` only marks them: the app's tooling extracts and compiles them.

import { defineMessages } from '@vertique/ui-core'

export const shopMessages = defineMessages({
  approveTitle: {
    id: 'shop.approve.title',
    defaultMessage: 'Approve this return?',
    description: 'Heading of the dialog that asks the manager to approve a return.'
  },
  approveDescription: {
    id: 'shop.approve.description',
    defaultMessage: '{customer} will be refunded {amount} {currency}.',
    description: 'Body of the approve dialog. {customer} is the customer name, {amount} the refund amount and {currency} its currency code.'
  },
  approveConfirm: {
    id: 'shop.approve.confirm',
    defaultMessage: 'Approve',
    description: 'Button that approves the return in the dialog.'
  },
  approveCancel: {
    id: 'shop.approve.cancel',
    defaultMessage: 'Cancel',
    description: 'Button that closes the approve dialog without approving.'
  },
  approveDone: {
    id: 'shop.approve.done',
    defaultMessage: 'Return {id} approved.',
    description: 'Notice after a return was approved. {id} is the return number.'
  },
  approveRefused: {
    id: 'shop.approve.refused',
    defaultMessage: 'The shop did not approve return {id}.',
    description: 'Notice when the shop refused to approve a return. {id} is the return number.'
  },
  approveUnknown: {
    id: 'shop.approve.unknown',
    defaultMessage: 'The outcome of return {id} is unknown. The list was reloaded.',
    description: 'Notice when it is not known whether an approval worked, so the list was reloaded. {id} is the return number.'
  },
  colItem: {
    id: 'shop.col.item',
    defaultMessage: 'Item',
    description: 'Column heading of the returned item.'
  },
  colCustomer: {
    id: 'shop.col.customer',
    defaultMessage: 'Customer',
    description: 'Column heading and detail label of the customer.'
  },
  colAmount: {
    id: 'shop.col.amount',
    defaultMessage: 'Amount',
    description: 'Column heading and detail label of the refund amount.'
  },
  colStatus: {
    id: 'shop.col.status',
    defaultMessage: 'Status',
    description: 'Column heading and detail label of the return status.'
  },
  statusApproved: {
    id: 'shop.status.approved',
    defaultMessage: 'Approved',
    description: 'Status of a return that a manager approved.'
  },
  statusRequested: {
    id: 'shop.status.requested',
    defaultMessage: 'Requested',
    description: 'Status of a return that waits for approval.'
  },
  filterStatus: {
    id: 'shop.filter.status',
    defaultMessage: 'Status',
    description: 'Label of the filter that selects returns by status.'
  },
  detailClose: {
    id: 'shop.detail.close',
    defaultMessage: 'Close',
    description: 'Button that closes the detail panel of a return.'
  },
  approveAction: {
    id: 'shop.approve.action',
    defaultMessage: 'Approve return',
    description: 'Button in the detail panel that opens the approve dialog.'
  },
  returnsTitle: {
    id: 'shop.returns.title',
    defaultMessage: 'Returns',
    description: 'Heading of the list of returns.'
  },
  returnsDenied: {
    id: 'shop.returns.denied',
    defaultMessage: 'You do not have access to returns.',
    description: 'Shown when the user may not see returns.'
  },
  returnsFailed: {
    id: 'shop.returns.failed',
    defaultMessage: 'Returns could not be loaded.',
    description: 'Shown when the list of returns could not be loaded. A status code in brackets may follow.'
  },
  returnsRetry: {
    id: 'shop.returns.retry',
    defaultMessage: 'Try again',
    description: 'Button that loads the list of returns again.'
  },
  returnsCaption: {
    id: 'shop.returns.caption',
    defaultMessage: 'Returns',
    description: 'Name of the returns table, read by screen readers.'
  },
  returnsEmpty: {
    id: 'shop.returns.empty',
    defaultMessage: 'No returns match.',
    description: 'Shown when no return matches the filters.'
  },
  newDone: {
    id: 'shop.new.done',
    defaultMessage: 'Return {id} opened.',
    description: 'Notice after a return was opened. {id} is the return number.'
  },
  newRefused: {
    id: 'shop.new.refused',
    defaultMessage: 'The shop did not accept this return.',
    description: 'Notice when the shop did not accept a new return.'
  },
  newUnknown: {
    id: 'shop.new.unknown',
    defaultMessage: 'The outcome is unknown. Check the Returns list before trying again.',
    description: 'Notice when it is not known whether a new return was recorded.'
  },
  newTitle: {
    id: 'shop.new.title',
    defaultMessage: 'Open a return',
    description: 'Heading of the form that opens a return.'
  },
  newSending: {
    id: 'shop.new.sending',
    defaultMessage: 'Sending…',
    description: 'Label of the submit button while the request is sent.'
  },
  newSubmit: {
    id: 'shop.new.submit',
    defaultMessage: 'Open return',
    description: 'Label of the button that opens the return.'
  },
  newHint: {
    id: 'shop.new.hint',
    defaultMessage: 'A manager approves returns after you open them.',
    description: 'Hint shown to users who cannot approve returns themselves.'
  }
})
