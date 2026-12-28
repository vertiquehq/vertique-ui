<script lang="ts">
  import type {} from '@vertique/ui-console/svelte'

  let seen: unknown
</script>

<vertique-console views={[]} shortcuts={false} onvertique-view-selected={event => seen = event.detail.id}
  onvertique-overview-refresh={event => seen = event.detail.id}></vertique-console>
