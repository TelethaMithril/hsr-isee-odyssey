<script setup lang="ts">
withDefaults(defineProps<{ name: string; size?: number }>(), { size: 16 })
</script>

<template>
  <svg
    class="glyph"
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
    <!-- 属性 -->
    <template v-if="name === '物理'">
      <path d="M12 2.6l2.2 7.2 7.2 2.2-7.2 2.2L12 21.4l-2.2-7.2L2.6 12l7.2-2.2z" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </template>
    <template v-else-if="name === '火'">
      <path d="M12 2.8c1.8 3 5.3 4.8 5.3 9.2a5.3 5.3 0 0 1-10.6 0c0-1.7.7-3 1.7-4.3.2 1.4 1 2.3 1.9 2.7C10 7.8 10.6 5.2 12 2.8z" />
      <path d="M12 13.2c.9 1.1 1.9 1.9 1.9 3.3a1.9 1.9 0 0 1-3.8 0c0-1.4 1-2.2 1.9-3.3z" />
    </template>
    <template v-else-if="name === '冰'">
      <path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2L3.8 16.8" />
      <path d="M9.4 4.2L12 6.3l2.6-2.1M9.4 19.8L12 17.7l2.6 2.1" />
    </template>
    <template v-else-if="name === '雷'">
      <path d="M13.4 2.4L5.6 13.2h5.3L10 21.6l8.4-11.4h-5.3z" />
    </template>
    <template v-else-if="name === '风'">
      <path d="M3.6 9.4c2.8-4 9.4-4.4 12.5-1.2 2.6 2.7 1.6 6.3-1.4 6.8-2.5.4-4.2-1.2-3.8-3.3" />
      <path d="M4 13.4c1.8 4.3 7 6.7 12.5 4.9" />
    </template>
    <template v-else-if="name === '量子'">
      <circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none" />
      <ellipse cx="12" cy="12" rx="9" ry="3.9" />
      <ellipse cx="12" cy="12" rx="9" ry="3.9" transform="rotate(60 12 12)" />
      <ellipse cx="12" cy="12" rx="9" ry="3.9" transform="rotate(120 12 12)" />
    </template>
    <template v-else-if="name === '虚数'">
      <path d="M12 21.5V8.2M12 13.4L8 9.8M12 10.6l4-3.6M12 16.6l-4.6-3.4M12 13.6l4.6-3.4" />
      <path d="M12 2.6c-2.4 1.3-2.4 4.1 0 5.5 2.4-1.4 2.4-4.2 0-5.5z" />
    </template>

    <!-- 命途 -->
    <template v-else-if="name === '毁灭'">
      <path d="M12 2.4l1.9 3.8v7.4h3.2L12 21.8l-5.1-8.2h3.2V6.2z" />
    </template>
    <template v-else-if="name === '巡猎'">
      <path d="M4.6 19.4L19.4 4.6M11 4.6h8.4V13" />
      <path d="M4.6 14.6v4.8h4.8" />
    </template>
    <template v-else-if="name === '智识'">
      <path d="M3 6.2c3-1.2 6-1.2 9 .6 3-1.8 6-1.8 9-.6v12.6c-3-1.2-6-1.2-9 .6-3-1.8-6-1.8-9-.6z" />
      <path d="M12 6.8v12.8" />
    </template>
    <template v-else-if="name === '同谐'">
      <circle cx="12" cy="5.8" r="2.4" />
      <circle cx="5.8" cy="17.4" r="2.4" />
      <circle cx="18.2" cy="17.4" r="2.4" />
      <path d="M10.7 7.9l-3.6 7.2M13.3 7.9l3.6 7.2M8.2 17.4h7.6" />
    </template>
    <template v-else-if="name === '虚无'">
      <path d="M20 12a8 8 0 1 0-8 8c3.4 0 6-2.5 6-5.8 0-2.5-2-4.4-4.4-4.4-2 0-3.5 1.5-3.5 3.4 0 1.3.9 2.3 2.1 2.3" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </template>
    <template v-else-if="name === '存护'">
      <path d="M12 2.8l7 2.7v5.8c0 4.4-2.9 7.7-7 9.6-4.1-1.9-7-5.2-7-9.6V5.5z" />
      <path d="M12 8.2l2.3 2.6L12 15.8l-2.3-5z" />
    </template>
    <template v-else-if="name === '丰饶'">
      <path d="M12 21.4V7.6" />
      <path d="M12 8.2c0-3.2 2-5.2 5.3-5.2 0 3.2-2 5.2-5.3 5.2zM12 8.2c0-3.2-2-5.2-5.3-5.2 0 3.2 2 5.2 5.3 5.2z" />
      <path d="M12 13.2c0-3.2 2-5.2 5.3-5.2 0 3.2-2 5.2-5.3 5.2zM12 13.2c0-3.2-2-5.2-5.3-5.2 0 3.2 2 5.2 5.3 5.2z" />
      <path d="M12 18.2c0-3.2 2-5.2 5.3-5.2 0 3.2-2 5.2-5.3 5.2zM12 18.2c0-3.2-2-5.2-5.3-5.2 0 3.2 2 5.2 5.3 5.2z" />
    </template>
    <template v-else-if="name === '记忆'">
      <path d="M12 2.4l6.2 6.6L12 21.6 5.8 9z" />
      <path d="M5.8 9h12.4M12 2.4L9 9l3 12.6L15 9z" />
    </template>
    <template v-else-if="name === '欢愉'">
      <path d="M4 6.2c2.5-1.5 5-2 8-2s5.5.5 8 2c0 5.8-2 9.8-5 12.3-1 .8-2 1.2-3 1.2s-2-.4-3-1.2C6 16 4 12 4 6.2z" />
      <path d="M8.4 10.4c1 .8 2.1.8 3.1 0M12.5 10.4c1 .8 2.1.8 3.1 0M9 14.6c1.8 1.6 4.2 1.6 6 0" />
    </template>
    <template v-else-if="name === '终末'">
      <path d="M6 3.2h12M6 20.8h12M7.2 3.2c0 5 4.8 6 4.8 8.8s-4.8 3.8-4.8 8.8M16.8 3.2c0 5-4.8 6-4.8 8.8s4.8 3.8 4.8 8.8" />
    </template>
    <template v-else>
      <!-- 远端新增的命途 / 属性：没有内置图标时用通用星芒，颜色由角色表配色决定 -->
      <path d="M12 2.8l2.2 7 7 2.2-7 2.2-2.2 7-2.2-7-7-2.2 7-2.2z" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </template>
  </svg>
</template>

<style scoped>
.glyph {
  display: inline-block;
  flex: none;
  vertical-align: middle;
}
</style>
