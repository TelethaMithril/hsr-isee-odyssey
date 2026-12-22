<script setup lang="ts">
import { computed } from 'vue'
import { byId } from '../data/characters'
import { dragState } from '../composables/useDrag'
import { markImgBroken } from '../lib/img'

const char = computed(() => (dragState.payload ? byId(dragState.payload.id) : undefined))
const style = computed(() => ({
  transform: `translate3d(${dragState.x - 43}px, ${dragState.y - 58}px, 0)`,
}))
</script>

<template>
  <Teleport to="body">
    <div v-if="dragState.active && char" class="drag-ghost" :style="style">
      <img :src="char.img" :alt="char.name" draggable="false" @error="markImgBroken" />
      <span>{{ char.name }}</span>
    </div>
  </Teleport>
</template>

<style scoped>
.drag-ghost {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 400;
  width: 86px;
  height: 112px;
  border-radius: 12px;
  overflow: hidden;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #1a2544, #0c1326);
  border: 1px solid rgba(247, 224, 176, 0.85);
  box-shadow: 0 22px 44px -12px rgba(0, 0, 0, 0.9), 0 0 0 4px rgba(228, 189, 122, 0.16), 0 0 34px rgba(228, 189, 122, 0.35);
  transform-origin: center;
  rotate: -2deg;
  opacity: 0.96;
}
.drag-ghost img {
  width: 100%;
  height: 86px;
  object-fit: cover;
  flex: none;
}
.drag-ghost span {
  flex: 1;
  display: grid;
  place-items: center;
  font-size: 11.5px;
  font-weight: 600;
  color: #f6e6c8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 0 5px;
}
</style>
