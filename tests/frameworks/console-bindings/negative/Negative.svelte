<!-- Never built or mounted. A separate svelte-check run must fail on exactly the lines that follow an expect-error comment. -->
<script lang="ts">
  import type {} from '@vertique/ui-console/svelte'

  let seen: unknown
</script>

<vertique-console views={[]} shortcuts={false} onvertique-overview-refresh={event => seen = event.detail.id}></vertique-console>
<!-- expect-error: A misspelled property. -->
<vertique-console viewz={[]}></vertique-console>
<!-- expect-error: The shortcuts flag is a boolean. -->
<vertique-console shortcuts="no"></vertique-console>
<!-- expect-error: The refresh detail only names a card. -->
<vertique-console onvertique-overview-refresh={event => seen = event.detail.view}></vertique-console>
