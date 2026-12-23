<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: string
  min?: string
  max?: string
  unit?: string
  ariaLabel?: string
}>(), {
  min: '1.300',
  max: '1.500',
  unit: '',
  ariaLabel: '标准砂密度',
})

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const COLUMN_LABELS = ['第一位小数', '第二位小数', '第三位小数']

type Digits = [number, number, number]

function parseValue(s: string, fallback: number): number {
  const m = /^(\d+)\.(\d{1,3})$/.exec(s)
  if (!m) return fallback
  return Number(m[1]) * 1000 + Number(m[2].padEnd(3, '0'))
}

const bounds = computed(() => ({
  min: parseValue(props.min, 1300),
  max: parseValue(props.max, 1500),
}))

const intPart = computed(() => {
  const m = /^(\d+)\./.exec(props.modelValue) ?? /^(\d+)\./.exec(props.min)
  return m ? m[1] : '1'
})

const digits = computed<Digits>(() => {
  const m = /^\d+\.(\d)(\d)(\d)$/.exec(props.modelValue)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [3, 0, 0]
})

function valueOf(d: Digits): string {
  return `${intPart.value}.${d.join('')}`
}

function clampDigits(d: Digits): Digits {
  const base = Number(intPart.value) * 1000
  const v = Math.min(bounds.value.max, Math.max(bounds.value.min, base + d[0] * 100 + d[1] * 10 + d[2]))
  const s = String(v - base).padStart(3, '0')
  return [Number(s[0]), Number(s[1]), Number(s[2])]
}

function allowedDigits(col: number): number[] {
  const { min, max } = bounds.value
  const base = Number(intPart.value) * 1000
  const d = digits.value
  const result: number[] = []
  for (let digit = 0; digit <= 9; digit++) {
    const start = col === 0
      ? base + digit * 100
      : col === 1
        ? base + d[0] * 100 + digit * 10
        : base + d[0] * 100 + d[1] * 10 + digit
    const span = col === 0 ? 99 : col === 1 ? 9 : 0
    if (start + span >= min && start <= max) result.push(digit)
  }
  return result
}

const open = ref(false)
const activeCol = ref(0)
const activeRow = ref<Digits>([...digits.value] as Digits)
const menuStyle = ref<Record<string, string>>({})
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const listRefs = ref<(HTMLElement | null)[]>([null, null, null])
const listId = `custom-select-${Math.random().toString(36).slice(2, 8)}`

function setListRef(col: number, el: unknown) {
  listRefs.value[col] = el instanceof HTMLElement ? el : null
}

function updateMenuPlacement() {
  const rect = trigger.value?.getBoundingClientRect()
  if (!rect) return
  const width = Math.min(Math.max(rect.width, 300), window.innerWidth - 32)
  const left = Math.min(Math.max(16, rect.left), window.innerWidth - width - 16)
  menuStyle.value = {
    top: `${rect.bottom + 6}px`,
    left: `${left}px`,
    minWidth: `${width}px`,
  }
}

function scrollActive(col: number, behavior: ScrollBehavior = 'smooth') {
  const list = listRefs.value[col]
  if (!list) return
  const item = list.querySelector<HTMLElement>(`[data-digit="${activeRow.value[col]}"]`)
  if (!item) return
  const top = item.offsetTop
  const bottom = top + item.offsetHeight
  const viewTop = list.scrollTop
  const viewBottom = viewTop + list.clientHeight
  if (top < viewTop) list.scrollTo({ top: Math.max(0, top - 6), behavior })
  else if (bottom > viewBottom) list.scrollTo({ top: bottom - list.clientHeight + 6, behavior })
}

function openMenu() {
  if (open.value) return
  activeRow.value = [...digits.value] as Digits
  activeCol.value = 0
  updateMenuPlacement()
  open.value = true
  nextTick(() => {
    for (let col = 0; col < 3; col++) scrollActive(col, 'auto')
  })
}

function closeMenu(restoreFocus = false) {
  if (!open.value) return
  open.value = false
  if (restoreFocus) trigger.value?.focus()
}

function toggle() {
  open.value ? closeMenu() : openMenu()
}

function setDigit(col: number, digit: number) {
  const next = [...digits.value] as Digits
  next[col] = digit
  activeRow.value = clampDigits(next)
  emit('update:modelValue', valueOf(activeRow.value))
  activeCol.value = col
}

function finish() {
  closeMenu(true)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (open.value) {
      e.preventDefault()
      closeMenu(true)
    }
    return
  }
  if (e.key === 'Tab') {
    closeMenu()
    return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (!open.value) { openMenu(); return }
    const allowed = allowedDigits(activeCol.value)
    const idx = allowed.indexOf(activeRow.value[activeCol.value])
    const nextIdx = Math.min(allowed.length - 1, Math.max(0, (idx < 0 ? 0 : idx) + (e.key === 'ArrowDown' ? 1 : -1)))
    activeRow.value[activeCol.value] = allowed[nextIdx]
    scrollActive(activeCol.value)
    return
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    if (!open.value) { openMenu(); return }
    activeCol.value = Math.min(2, Math.max(0, activeCol.value + (e.key === 'ArrowRight' ? 1 : -1)))
    return
  }
  if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    if (!open.value) { openMenu(); return }
    const allowed = allowedDigits(activeCol.value)
    activeRow.value[activeCol.value] = allowed[e.key === 'Home' ? 0 : allowed.length - 1]
    scrollActive(activeCol.value)
    return
  }
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    if (!open.value) openMenu()
    else finish()
    return
  }
  if (open.value && /^[0-9]$/.test(e.key)) {
    e.preventDefault()
    const col = activeCol.value
    const digit = Number(e.key)
    if (allowedDigits(col).includes(digit)) {
      setDigit(col, digit)
      activeCol.value = Math.min(2, col + 1)
    }
  }
}

function isInsideMenu(node: Node | null) {
  return !!menuEl.value?.contains(node)
}

function onPointerDownOutside(e: PointerEvent) {
  const target = e.target as Node
  if (open.value && !root.value?.contains(target) && !isInsideMenu(target)) closeMenu()
}

function onFocusOut(e: FocusEvent) {
  const next = e.relatedTarget as Node | null
  if (open.value && next && !root.value?.contains(next) && !isInsideMenu(next)) closeMenu()
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDownOutside, true)
  window.addEventListener('resize', updateMenuPlacement, true)
  window.addEventListener('scroll', updateMenuPlacement, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDownOutside, true)
  window.removeEventListener('resize', updateMenuPlacement, true)
  window.removeEventListener('scroll', updateMenuPlacement, true)
})
</script>

<template>
  <div ref="root" @focusout="onFocusOut">
    <button
      ref="trigger"
      type="button"
      class="tnum flex h-[43px] w-full cursor-pointer items-center justify-end rounded-[9px] border-[1.5px] bg-[#fbfdff] pr-14 pl-3 text-right text-[16px] text-ink outline-none transition-[border-color,box-shadow,background-color] duration-150 hover:border-accent/60 focus:border-accent focus:bg-white focus:ring-[3px] focus:ring-accent/15"
      :class="open ? 'border-accent bg-white ring-[3px] ring-accent/15' : 'border-line'"
      role="combobox"
      :aria-label="ariaLabel"
      :aria-expanded="open"
      aria-haspopup="dialog"
      :aria-controls="listId"
      @click="toggle"
      @keydown="onKeydown"
    >
      <span class="truncate">{{ modelValue }}</span>
      <span class="unit-tag">{{ unit }}</span>
      <svg
        class="pointer-events-none absolute right-[42px] h-3.5 w-3.5 text-muted transition-transform duration-200"
        :class="open ? 'rotate-180 text-accent-dark' : ''"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <Teleport to="body">
      <Transition name="dropdown">
        <div
          v-if="open"
          :id="listId"
          ref="menuEl"
          class="fixed z-50 overflow-hidden rounded-xl border border-line bg-white shadow-[0_12px_32px_rgba(15,23,42,.15)]"
          :style="menuStyle"
          @keydown="onKeydown"
        >
          <!-- 数值预览 -->
          <div class="flex items-center justify-between gap-2 border-b border-line/80 bg-[#f8fafc] px-3 py-2">
            <div class="tnum flex items-baseline text-[22px] leading-none font-bold text-ink">
              <span>{{ intPart }}.</span>
              <span
                v-for="(d, i) in digits"
                :key="i"
                class="rounded px-0.5 transition-colors duration-150"
                :class="activeCol === i ? 'bg-accent/12 text-accent-dark' : ''"
              >{{ d }}</span>
              <span v-if="unit" class="ml-1.5 text-xs font-normal text-muted">{{ unit }}</span>
            </div>
            <span class="tnum text-[11px] text-muted">{{ min }} – {{ max }}</span>
          </div>

          <!-- 三列数位 -->
          <div class="grid grid-cols-3 divide-x divide-line/70">
            <div v-for="col in 3" :key="col" class="min-w-0">
              <div
                class="border-b border-line/70 py-1.5 text-center text-[11px] font-semibold transition-colors"
                :class="activeCol === col - 1 ? 'bg-accent/8 text-accent-dark' : 'bg-[#f8fafc] text-muted'"
              >{{ COLUMN_LABELS[col - 1] }}</div>
              <div
                :ref="(el) => setListRef(col - 1, el)"
                class="nice-scroll relative h-[190px] overflow-y-auto p-1"
              >
                <button
                  v-for="digit in 10"
                  :key="digit"
                  type="button"
                  :data-digit="digit - 1"
                  class="tnum flex h-8 w-full cursor-pointer items-center justify-center rounded-lg text-[15px] font-semibold transition-[background-color,color,transform] duration-100 active:scale-[.96]"
                  :class="[
                    !allowedDigits(col - 1).includes(digit - 1)
                      ? 'cursor-not-allowed text-[#cbd5e1]'
                      : digit - 1 === digits[col - 1]
                        ? 'bg-accent text-white shadow-sm'
                        : digit - 1 === activeRow[col - 1]
                          ? 'bg-accent/10 text-accent-dark'
                          : 'text-[#334155] hover:bg-slate-50',
                  ]"
                  :disabled="!allowedDigits(col - 1).includes(digit - 1)"
                  @click="setDigit(col - 1, digit - 1)"
                >{{ digit - 1 }}</button>
              </div>
            </div>
          </div>

          <!-- 操作提示 -->
          <div class="flex items-center justify-between gap-2 border-t border-line/80 bg-[#f8fafc] px-3 py-1.5">
            <span class="text-[11px] text-muted">↑↓ 选数 · ←→ 换列 · 可直接键入</span>
            <button
              type="button"
              class="cursor-pointer rounded-md bg-accent px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-accent-dark active:scale-[.97]"
              @click="finish"
            >完成</button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
