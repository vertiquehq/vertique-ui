<!-- Never built or mounted. vue-tsc checks it: every `@vue-expect-error` must hide a real error, or the check fails. -->
<script setup lang="ts">
import type {} from '@vertique/ui-forms/vue'
import type {} from '@vertique/ui-table/vue'

let seen: unknown
</script>

<template>
  <vertique-form :schema.prop="{}" :disabled.prop="true" @vertique-form-dirty="seen = $event.detail.dirty" />
  <vertique-table caption="Items" :selectable.prop="true" @vertique-table-sort="seen = $event.detail.columnId" />
  <!-- @vue-expect-error A misspelled property. -->
  <vertique-form :schemaa.prop="{}" />
  <!-- @vue-expect-error A misspelled property, without the modifier. -->
  <vertique-form :schemaa="{}" />
  <!-- @vue-expect-error A disabled flag is a boolean. -->
  <vertique-form :disabled.prop="'yes'" />
  <!-- @vue-expect-error A caption is text. -->
  <vertique-table :caption.prop="3" />
  <!-- @vue-expect-error A read-only property is not a binding. -->
  <vertique-form :dirty.prop="true" />
  <!-- @vue-expect-error The dirty detail has no such field. -->
  <vertique-form @vertique-form-dirty="seen = $event.detail.nope" />
  <!-- @vue-expect-error The table fires no such event. -->
  <vertique-table @vertique-table-nope="seen = $event" />
</template>
