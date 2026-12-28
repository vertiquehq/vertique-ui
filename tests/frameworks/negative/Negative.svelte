<!-- Never built or mounted. A separate svelte-check run must fail on exactly the lines that follow an expect-error comment. -->
<script lang="ts">
  import type {} from '@vertique/ui-forms/svelte'
  import type {} from '@vertique/ui-table/svelte'

  let seen: unknown
</script>

<vertique-form schema={{}} disabled={true} onvertique-form-dirty={event => seen = event.detail.dirty}></vertique-form>
<vertique-table caption="Items" selectable={true} onvertique-table-sort={event => seen = event.detail.columnId}></vertique-table>
<!-- expect-error: A misspelled property. -->
<vertique-form schemaa={{}}></vertique-form>
<!-- expect-error: A disabled flag is a boolean. -->
<vertique-form disabled="yes"></vertique-form>
<!-- expect-error: A caption is text. -->
<vertique-table caption={3}></vertique-table>
<!-- expect-error: A read-only property is not a binding. -->
<vertique-form dirty={true}></vertique-form>
<!-- expect-error: The dirty detail has no such field. -->
<vertique-form onvertique-form-dirty={event => seen = event.detail.nope}></vertique-form>
