<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: number
  min?: number
  max?: number
  step?: number
  ariaLabel?: string
}>(), {
  min: 1.6,
  max: 2.4,
  step: 0.01,
  ariaLabel: '最大干密度',
})

const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

const HOLD_DELAY = 300
const HOLD_INTERVAL = 50

const delayTimer = ref<ReturnType<typeof setTimeout> | null>(null)
const repeatTimer = ref<ReturnType<typeof setInterval> | null>(null)
const bumpKey = ref(0)

const display = computed(() => props.modelValue.toFixed(2))
const canMinus = computed(() => props.modelValue > props.min + 1e-9)
const canPlus = computed(() => props.modelValue < props.max - 1e-9)

function clamp(v: number) {
  return Math.min(props.max, Math.max(props.min, Math.round(v * 100) / 100))
}

function step(dir: -1 | 1) {
  const next = clamp(props.modelValue + dir * props.step)
  if (Math.abs(next - props.modelValue) < 1e-9) return
  emit('update:modelValue', next)
  bumpKey.value++
}

function stopHold() {
  if (delayTimer.value) {
    clearTimeout(delayTimer.value)
    delayTimer.value = null
  }
  if (repeatTimer.value) {
    clearInterval(repeatTimer.value)
    repeatTimer.value = null
  }
}

function onPointerDown(e: PointerEvent, dir: -1 | 1) {
  if (dir < 0 ? !canMinus.value : !canPlus.value) return
  e.preventDefault()
  const btn = e.currentTarget as HTMLButtonElement
  try { btn.setPointerCapture(e.pointerId) } catch { /* ignore */ }
  stopHold()
  step(dir)
  delayTimer.value = setTimeout(() => {
    delayTimer.value = null
    repeatTimer.value = setInterval(() => {
      if (dir < 0 ? !canMinus.value : !canPlus.value) {
        stopHold()
        return
      }
      step(dir)
    }, HOLD_INTERVAL)
  }, HOLD_DELAY)
}

function onVisibilityChange() {
  if (document.hidden) stopHold()
}

onMounted(() => {
  window.addEventListener('blur', stopHold)
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  stopHold()
  window.removeEventListener('blur', stopHold)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<template>
  <div class="flex h-[43px] items-stretch gap-1.5">
    <button
      type="button"
      class="relative flex w-12 shrink-0 cursor-pointer items-center justify-center rounded-[9px] border-[1.5px] border-line bg-[#fbfdff] text-accent-dark transition-[background-color,border-color,color,transform] duration-100 hover:border-accent hover:bg-[#f0fdfa] active:scale-[.96] active:border-accent active:bg-accent active:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:bg-[#fbfdff] disabled:hover:text-accent-dark disabled:active:scale-100"
      aria-label="减小最大干密度"
      :disabled="!canMinus"
      @pointerdown="onPointerDown($event, -1)"
      @pointerup="stopHold"
      @pointercancel="stopHold"
      @lostpointercapture="stopHold"
      @contextmenu.prevent
    >
      <span class="h-[2px] w-4 rounded-[1px] bg-current" />
    </button>

    <output
      :key="bumpKey"
      class="tnum pop-once flex min-w-0 flex-1 items-center justify-center rounded-[9px] border-[1.5px] border-line bg-white text-center text-[17px] font-semibold text-ink"
      :aria-label="ariaLabel"
    >{{ display }}</output>

    <button
      type="button"
      class="relative flex w-12 shrink-0 cursor-pointer items-center justify-center rounded-[9px] border-[1.5px] border-line bg-[#fbfdff] text-accent-dark transition-[background-color,border-color,color,transform] duration-100 hover:border-accent hover:bg-[#f0fdfa] active:scale-[.96] active:border-accent active:bg-accent active:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:bg-[#fbfdff] disabled:hover:text-accent-dark disabled:active:scale-100"
      aria-label="增加最大干密度"
      :disabled="!canPlus"
      @pointerdown="onPointerDown($event, 1)"
      @pointerup="stopHold"
      @pointercancel="stopHold"
      @lostpointercapture="stopHold"
      @contextmenu.prevent
    >
      <span class="absolute h-[2px] w-4 rounded-[1px] bg-current" />
      <span class="absolute h-4 w-[2px] rounded-[1px] bg-current" />
    </button>
  </div>
</template>
