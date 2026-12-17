<script setup lang="ts">
import { Film, Trash2 } from '@lucide/vue'
import type { Card } from '../api/media'
import { library, type Bookmark } from '../storage/library'
import { clock } from '../player/playlist'
defineProps<{ items: (Card | Bookmark)[]; withSource?: boolean; removable?: boolean }>()
defineEmits<{ remove: [item: Card] }>()
</script>
<template>
  <div class="grid">
    <article v-for="item in items" :key="JSON.stringify([item.site, item.id])">
      <RouterLink :to="{ name: 'watch', params: { site: item.site, id: item.id } }">
        <div class="poster">
          <Film />
          <img
            v-if="item.poster"
            :src="item.poster"
            loading="lazy"
            alt=""
            @error="($event.target as HTMLImageElement).hidden = true"
          />
          <span v-if="item.remark">{{ item.remark }}</span>
          <progress
            v-if="'position' in item && item.duration"
            :value="item.position"
            :max="item.duration"
          ></progress>
        </div>
        <h3>{{ item.title }}</h3>
        <small v-if="'episode' in item">{{ item.episode }} · {{ clock(item.position) }}</small>
        <small v-else>{{ [item.year, item.genre].filter(Boolean).join(' · ') }}</small>
        <small v-if="withSource">{{ library.sites.find((s) => s.id === item.site)?.name }}</small>
      </RouterLink>
      <button
        v-if="removable"
        class="remove icon"
        :aria-label="'移除 ' + item.title"
        @click="$emit('remove', item)"
      >
        <Trash2 />
      </button>
    </article>
  </div>
</template>
