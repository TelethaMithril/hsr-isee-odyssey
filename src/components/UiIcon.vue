<script setup lang="ts">
withDefaults(defineProps<{ name: string; size?: number }>(), { size: 16 })
</script>

<template>
  <svg
    class="uicon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="name === 'search'">
      <circle cx="10.8" cy="10.8" r="6.6" />
      <path d="M15.8 15.8l4.6 4.6" />
    </template>
    <template v-else-if="name === 'close'">
      <path d="M6 6l12 12M18 6L6 18" />
    </template>
    <template v-else-if="name === 'plus'">
      <path d="M12 5v14M5 12h14" />
    </template>
    <template v-else-if="name === 'check'">
      <path d="M5 12.5l4.4 4.4L19 6.6" />
    </template>
    <template v-else-if="name === 'copy'">
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.2" />
      <path d="M15.5 8.5V6.7a2.2 2.2 0 0 0-2.2-2.2H6.7a2.2 2.2 0 0 0-2.2 2.2v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" />
    </template>
    <template v-else-if="name === 'share'">
      <circle cx="18" cy="5.5" r="2.4" />
      <circle cx="6" cy="12" r="2.4" />
      <circle cx="18" cy="18.5" r="2.4" />
      <path d="M8.2 10.9l7.6-4.3M8.2 13.1l7.6 4.3" />
    </template>
    <template v-else-if="name === 'image'">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.6" />
      <circle cx="8.6" cy="9.6" r="1.5" />
      <path d="M4.5 17l4.8-4.4 3.4 3 2.7-2.3 4.4 3.9" />
    </template>
    <template v-else-if="name === 'upload'">
      <path d="M12 15.5V4.5M7.6 8.8L12 4.5l4.4 4.3M4.5 15v3.3a1.7 1.7 0 0 0 1.7 1.7h11.6a1.7 1.7 0 0 0 1.7-1.7V15" />
    </template>
    <template v-else-if="name === 'download'">
      <path d="M12 4.5v11M7.6 11.2L12 15.5l4.4-4.3M4.5 15v3.3a1.7 1.7 0 0 0 1.7 1.7h11.6a1.7 1.7 0 0 0 1.7-1.7V15" />
    </template>
    <template v-else-if="name === 'reset'">
      <path d="M4.5 5v5.2h5.2" />
      <path d="M5.2 10.2A7.6 7.6 0 1 1 6 17.2" />
    </template>
    <template v-else-if="name === 'trash'">
      <path d="M4.5 7h15M9.3 7V4.8h5.4V7M6.5 7l.9 12.1a1.6 1.6 0 0 0 1.6 1.4h6a1.6 1.6 0 0 0 1.6-1.4L17.5 7" />
      <path d="M10.2 10.8v5.6M13.8 10.8v5.6" />
    </template>
    <template v-else-if="name === 'edit'">
      <path d="M4.5 19.5l1-4.4L16.8 3.8a1.6 1.6 0 0 1 2.3 0l1.1 1.1a1.6 1.6 0 0 1 0 2.3L8.9 18.5z" />
      <path d="M14.6 6l3.4 3.4" />
    </template>
    <template v-else-if="name === 'chevron'">
      <path d="M6 9.2l6 6 6-6" />
    </template>
    <template v-else-if="name === 'bookmark'">
      <path d="M6.2 4.6A1.6 1.6 0 0 1 7.8 3h8.4a1.6 1.6 0 0 1 1.6 1.6V21l-5.8-3.7L6.2 21z" />
    </template>
    <template v-else-if="name === 'info'">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.2M12 7.7v.2" />
    </template>
    <template v-else-if="name === 'alert'">
      <path d="M12 3.4L21.2 19.6H2.8z" />
      <path d="M12 9.4v4.6M12 16.8v.2" />
    </template>
    <template v-else-if="name === 'more'">
      <circle cx="5.5" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </template>
    <template v-else-if="name === 'sliders'">
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
      <circle cx="15" cy="7" r="1.9" />
      <circle cx="9" cy="12" r="1.9" />
      <circle cx="17" cy="17" r="1.9" />
    </template>
    <template v-else-if="name === 'spark'">
      <path
        d="M12 2.4l2.3 7.3 7.3 2.3-7.3 2.3L12 21.6l-2.3-7.3L2.4 12l7.3-2.3z"
        fill="currentColor"
        stroke="none"
      />
    </template>
    <template v-else>
      <circle cx="12" cy="12" r="8" />
    </template>
  </svg>
</template>

<style scoped>
.uicon {
  display: inline-block;
  flex: none;
  vertical-align: middle;
}
</style>
