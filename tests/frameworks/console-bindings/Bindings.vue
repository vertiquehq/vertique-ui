<!-- Never built or mounted. vue-tsc checks it: every `@vue-expect-error` must hide a real error, or the check fails. -->
<script setup lang="ts">
import type {} from '@vertique/ui-console/vue'

let seen: unknown
</script>

<template>
  <vertique-console :views.prop="[]" :shortcuts.prop="false" @vertique-view-selected="seen = $event.detail.id"
    @vertique-overview-refresh="seen = $event.detail.id" />
  <!-- @vue-expect-error A misspelled property. -->
  <vertique-console :viewz.prop="[]" />
  <!-- @vue-expect-error The shortcuts flag is a boolean. -->
  <vertique-console :shortcuts.prop="'no'" />
  <!-- @vue-expect-error The refresh detail only names a card. -->
  <vertique-console @vertique-overview-refresh="seen = $event.detail.view" />
</template>
