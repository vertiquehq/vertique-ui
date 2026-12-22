// React JSX proof for the console, typed only by the packed `./react` entry.
import type {} from '@vertique/ui-console/react'

export const valid = <vertique-console views={[]} shortcuts={false}
  onvertique-view-selected={event => event.detail.id}
  onvertique-overview-refresh={event => event.detail.id} />

export const misspelled = <>
  {/* @ts-expect-error A misspelled property. */}
  <vertique-console viewz={[]} />
</>

export const wrongDetail = <>
  {/* @ts-expect-error The refresh detail only names a card. */}
  <vertique-console onvertique-overview-refresh={event => event.detail.view} />
</>
