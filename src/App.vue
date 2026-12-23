<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch, watchEffect } from 'vue'
import CustomSelect from './components/CustomSelect.vue'
import DensityStepper from './components/DensityStepper.vue'
import {
  calculate,
  defaultRing,
  defaultSand,
  fx,
  loadSaved,
  makeCopyText,
  SAND_RS_MAX,
  SAND_RS_MIN,
  sanitizeNumber,
  saveState,
  type Mode,
  type RingForm,
  type SandForm,
} from './lib/compaction'

const saved = loadSaved()
const mode = ref<Mode>(saved?.mode ?? 'sand')
const sand = reactive<SandForm>(saved?.sand ?? defaultSand())
const ring = reactive<RingForm>(saved?.ring ?? defaultRing())
const slideDir = ref<'next' | 'prev'>('next')

function setMode(next: Mode) {
  if (next === mode.value) return
  slideDir.value = next === 'ring' ? 'next' : 'prev'
  mode.value = next
}

/* 移动端表单切换时，让所在网格行平滑伸缩 */
const PANEL_SWITCH_MS = 320
const panelWrap = ref<HTMLElement | null>(null)
let panelHeightBefore: number | null = null

watch(mode, () => {
  const wrap = panelWrap.value
  panelHeightBefore = wrap?.getBoundingClientRect().height ?? null
  if (wrap && panelHeightBefore !== null) wrap.style.height = `${panelHeightBefore}px`
}, { flush: 'pre' })

function onPanelEnter(el: Element, done: () => void) {
  const wrap = panelWrap.value
  const from = panelHeightBefore
  panelHeightBefore = null
  if (!wrap || from === null) { done(); return }

  const to = (el as HTMLElement).offsetHeight
  wrap.style.transition = 'none'
  wrap.style.height = `${from}px`
  void wrap.offsetHeight
  wrap.style.transition = `height ${PANEL_SWITCH_MS}ms cubic-bezier(.22, 1, .36, 1)`
  wrap.style.height = `${to}px`
  setTimeout(() => {
    wrap.style.height = ''
    wrap.style.transition = ''
    done()
  }, PANEL_SWITCH_MS)
}

function onPanelAfterEnter() {
  if (panelWrap.value) {
    panelWrap.value.style.height = ''
    panelWrap.value.style.transition = ''
  }
}

/* 结果卡片切换时的平滑伸缩 */
const RESULT_SWITCH_MS = 320
const resultBody = ref<HTMLElement | null>(null)
let resultHeightBefore: number | null = null

watch(mode, () => {
  resultHeightBefore = resultBody.value?.getBoundingClientRect().height ?? null
}, { flush: 'pre' })

function onResultEnter(el: Element, done: () => void) {
  const wrap = resultBody.value
  const from = resultHeightBefore
  resultHeightBefore = null
  if (!wrap || from === null) { done(); return }

  const to = (el as HTMLElement).offsetHeight
  wrap.style.transition = 'none'
  wrap.style.height = `${from}px`
  void wrap.offsetHeight
  wrap.style.transition = ''
  wrap.style.height = `${to}px`
  setTimeout(() => { wrap.style.height = ''; done() }, RESULT_SWITCH_MS)
}

function onResultAfterEnter() {
  if (resultBody.value) resultBody.value.style.height = ''
}

type NumKey = Exclude<keyof SandForm, 's_rs' | 's_rdmax'> | Exclude<keyof RingForm, 'r_rdmax'>
function onNum(key: NumKey, e: Event) {
  const input = e.target as HTMLInputElement
  const cleaned = sanitizeNumber(input.value)
  if (cleaned !== input.value) input.value = cleaned
  const target = (key.startsWith('s_') ? sand : ring) as unknown as Record<string, string>
  target[key] = cleaned
}

const result = computed(() => calculate(mode.value, sand, ring))
const Kr = computed(() => (result.value.ok ? Math.round(result.value.K * 10) / 10 : null))
const pass = computed(() => result.value.ok && Kr.value !== null && Kr.value >= result.value.req)
const kText = computed(() => (Kr.value === null ? '—' : `${Kr.value.toFixed(1)}%`))
const badgeText = computed(() => (result.value.ok ? (pass.value ? '合格' : '不合格') : '待计算'))
const progress = computed(() => {
  if (!result.value.ok || Kr.value === null || !(result.value.req > 0)) return 0
  return Math.min(100, Math.max(0, (Kr.value / result.value.req) * 100))
})

const detailRows = computed(() => {
  const r = result.value
  if (!r.ok) return [] as { key: string; label: string; value: string }[]
  const rows = mode.value === 'sand'
    ? [
        { key: 'mNet', label: '净灌砂质量', value: fx(r.mNet ?? 0, 1) + ' g' },
        { key: 'V', label: '试坑体积', value: fx(r.V, 1) + ' cm³' },
      ]
    : [{ key: 'V', label: '环刀体积', value: fx(r.V, 1) + ' cm³' }]
  rows.push(
    { key: 'rw', label: '湿密度', value: fx(r.rw, 2) + ' g/cm³' },
    { key: 'rd', label: '干密度', value: fx(r.rd, 2) + ' g/cm³' },
    { key: 'w', label: '含水率', value: fx(r.w, 1) + '%' },
    { key: 'rdmax', label: '最大干密度', value: fx(r.rdmax, 2) + ' g/cm³' },
  )
  return rows
})

watchEffect(() => saveState(mode.value, sand, ring))

/* ---------- 提示 & 复制 ---------- */

const toast = ref('')
const toastIcon = ref<'ok' | 'err'>('ok')
let toastTimer: ReturnType<typeof setTimeout> | null = null

function showToast(msg: string, icon: 'ok' | 'err' = 'ok') {
  toast.value = msg
  toastIcon.value = icon
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 1600)
}

onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer)
})

function fallbackCopy(text: string) {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try {
    document.execCommand('copy')
    showToast('已复制')
  } catch {
    showToast('复制失败', 'err')
  }
  document.body.removeChild(ta)
}

async function copyResult() {
  const r = result.value
  if (!r.ok || Kr.value === null) return
  const text = makeCopyText(mode.value, r, Kr.value, pass.value)
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      showToast('已复制')
      return
    } catch { /* fall through to legacy copy */ }
  }
  fallbackCopy(text)
}
</script>

<template>
  <div class="mx-auto max-w-280 px-4 pt-4.5 pb-26 min-[880px]:pb-10">
    <header class="field-rise mb-3.5 flex items-center justify-between gap-4" style="--i: 0">
      <div class="flex items-center gap-3">
        <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent-dark">
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 19h16M6 19V9l6-4 6 4v10M9 13h6M9 16h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>
        <div>
          <h1 class="m-0 text-[20px] leading-tight font-bold tracking-[.2px] text-ink">压实度计算器</h1>
          <p class="m-0 mt-0.5 text-[12.5px] text-muted">现场快速检测 · 灌砂法 / 环刀法</p>
        </div>
      </div>
      <div class="mono hidden rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12.5px] whitespace-nowrap text-accent-dark shadow-[0_1px_2px_rgba(15,23,42,.04)] min-[880px]:block">
        K = ρd / ρdmax × 100%
      </div>
    </header>

    <div class="relative mb-3.5 grid grid-cols-2 rounded-xl bg-[#dfe6ee] p-1" role="tablist" aria-label="检测方法">
      <div
        class="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-[9px] bg-white shadow-tab transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)]"
        :class="mode === 'ring' ? 'translate-x-full' : 'translate-x-0'"
      />
      <button
        v-for="m in (['sand', 'ring'] as Mode[])"
        :key="m"
        type="button"
        role="tab"
        :aria-selected="mode === m"
        class="relative z-10 cursor-pointer rounded-[9px] py-2.75 text-[15px] font-semibold transition-[color,transform] duration-200 active:scale-[.98]"
        :class="mode === m ? 'text-accent-dark' : 'text-[#475569] hover:text-ink'"
        @click="setMode(m)"
      >{{ m === 'sand' ? '灌砂法' : '环刀法' }}</button>
    </div>

    <div class="grid grid-cols-1 items-start gap-4 min-[880px]:grid-cols-[minmax(0,1fr)_372px]">
      <div ref="panelWrap" class="min-w-0 overflow-hidden">
        <Transition :name="`panel-${slideDir}`" mode="out-in" @enter="onPanelEnter" @after-enter="onPanelAfterEnter">
          <section :key="mode" class="card">
          <!-- 灌砂法 -->
          <div v-if="mode === 'sand'" class="grid grid-cols-2 gap-x-3.5 gap-y-3">
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 0">
              <span class="field-label">标准砂密度 ρs <span class="field-hint">按标定值</span></span>
              <CustomSelect v-model="sand.s_rs" :min="SAND_RS_MIN" :max="SAND_RS_MAX" unit="g/cm³" aria-label="标准砂密度" />
            </label>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 1">
              <span class="field-label">锥体砂质量 m4 <span class="field-hint">标定值</span></span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="sand.s_m4" @input="onNum('s_m4', $event)" />
                <span class="unit-tag">g</span>
              </span>
            </label>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 2">
              <span class="field-label">灌砂前 筒+砂 m1</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="sand.s_m1" @input="onNum('s_m1', $event)" />
                <span class="unit-tag">g</span>
              </span>
            </label>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 3">
              <span class="field-label">灌砂后 筒+砂 m2</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="sand.s_m2" @input="onNum('s_m2', $event)" />
                <span class="unit-tag">g</span>
              </span>
            </label>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 4">
              <span class="field-label">湿土质量 m</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="sand.s_ms" @input="onNum('s_ms', $event)" />
                <span class="unit-tag">g</span>
              </span>
            </label>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 5">
              <span class="field-label">含水率 w</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="sand.s_w" @input="onNum('s_w', $event)" />
                <span class="unit-tag">%</span>
              </span>
            </label>
            <div class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 6">
              <span class="field-label">最大干密度 ρdmax <span class="field-hint">g/cm³ · 长按 +/- 调节</span></span>
              <DensityStepper v-model="sand.s_rdmax" />
            </div>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 7">
              <span class="field-label">要求压实度</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="sand.s_req" @input="onNum('s_req', $event)" />
                <span class="unit-tag">%</span>
              </span>
            </label>
          </div>

          <!-- 环刀法 -->
          <div v-else class="grid grid-cols-2 gap-x-3.5 gap-y-3">
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 0">
              <span class="field-label">环刀体积 V</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="ring.r_v" @input="onNum('r_v', $event)" />
                <span class="unit-tag">cm³</span>
              </span>
            </label>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 1">
              <span class="field-label">环刀质量 m0</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="ring.r_m0" @input="onNum('r_m0', $event)" />
                <span class="unit-tag">g</span>
              </span>
            </label>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 2">
              <span class="field-label">环刀+湿土质量 m1</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="ring.r_m1" @input="onNum('r_m1', $event)" />
                <span class="unit-tag">g</span>
              </span>
            </label>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 3">
              <span class="field-label">含水率 w</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="ring.r_w" @input="onNum('r_w', $event)" />
                <span class="unit-tag">%</span>
              </span>
            </label>
            <div class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 4">
              <span class="field-label">最大干密度 ρdmax <span class="field-hint">g/cm³ · 长按 +/- 调节</span></span>
              <DensityStepper v-model="ring.r_rdmax" />
            </div>
            <label class="field-rise flex min-w-0 flex-col gap-1.5" style="--i: 5">
              <span class="field-label">要求压实度</span>
              <span class="input-shell">
                <input class="num-input" type="text" inputmode="decimal" autocomplete="off" :value="ring.r_req" @input="onNum('r_req', $event)" />
                <span class="unit-tag">%</span>
              </span>
            </label>
          </div>

          <div class="mt-4 flex flex-wrap gap-x-5.5 gap-y-1 border-t border-dashed border-line pt-3 text-[12.5px] text-muted">
            <template v-if="mode === 'sand'">
              <span>试坑体积 <b class="mono font-semibold text-[#475569]">V = (m1 − m2 − m4) / ρs</b></span>
              <span>干密度 <b class="mono font-semibold text-[#475569]">ρd = ρw / (1 + 0.01w)</b></span>
            </template>
            <template v-else>
              <span>湿密度 <b class="mono font-semibold text-[#475569]">ρw = (m1 − m0) / V</b></span>
              <span>干密度 <b class="mono font-semibold text-[#475569]">ρd = ρw / (1 + 0.01w)</b></span>
            </template>
          </div>
          </section>
        </Transition>
      </div>

      <aside class="card min-[880px]:sticky min-[880px]:top-4">
        <div ref="resultBody" class="relative overflow-hidden transition-[height] duration-300 ease-[cubic-bezier(.22,1,.36,1)]">
          <Transition :name="`result-${slideDir}`" @enter="onResultEnter" @after-enter="onResultAfterEnter">
            <div :key="mode" class="w-full">
              <div class="text-[13px] font-semibold tracking-[.5px] text-muted">压实度 K</div>

        <div class="mt-0.5 min-h-16">
          <Transition name="value" mode="out-in">
            <div
              :key="kText"
              class="tnum leading-[1.05] font-bold tracking-[-1px] transition-colors duration-300"
              :class="result.ok ? (pass ? 'text-[56px] text-pass' : 'text-[56px] text-fail') : 'my-2.5 text-[22px] tracking-normal text-[#b6c2d0]'"
            >{{ result.ok ? kText : '待计算' }}</div>
          </Transition>
        </div>

        <Transition name="badge" mode="out-in">
          <div
            v-if="result.ok"
            :key="badgeText"
            class="badge-enter-active inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13.5px] font-bold"
            :class="pass ? 'bg-pass-bg text-pass' : 'bg-fail-bg text-fail'"
          >
            <svg v-if="pass" class="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <svg v-else class="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
            {{ badgeText }}
          </div>
        </Transition>

        <p class="mt-2 min-h-4.5 text-[12.5px] text-muted">
          {{ result.ok ? `要求压实度 ≥ ${result.req.toFixed(1)}%` : result.msg }}
        </p>

        <div v-if="result.ok" class="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            class="h-full rounded-full transition-[width,background-color] duration-500 ease-out"
            :class="pass ? 'bg-pass' : 'bg-fail'"
            :style="{ width: `${progress}%` }"
          />
        </div>

        <div class="relative mt-3 border-t border-dashed border-line pt-2.5">
          <TransitionGroup name="rows" tag="dl" class="relative m-0">
            <div v-for="row in detailRows" :key="row.key" class="flex justify-between gap-3 py-0.75 text-[13.5px]">
              <dt class="m-0 text-muted">{{ row.label }}</dt>
              <dd class="tnum m-0 font-semibold">{{ row.value }}</dd>
            </div>
          </TransitionGroup>
        </div>

              <div class="mt-3.5 grid grid-cols-1 gap-2">
                <button type="button" class="act-btn" :disabled="!result.ok" @click="copyResult">
                  <svg class="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <rect x="7" y="7" width="9" height="10" rx="2" stroke="currentColor" stroke-width="1.6" />
                    <path d="M13 7V5a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                  </svg>
                  复制结果
                </button>
              </div>
            </div>
          </Transition>
        </div>
      </aside>
    </div>
  </div>

  <!-- 移动端底部结果栏 -->
  <Transition name="mbar" appear>
    <div class="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-line bg-white/95 px-4 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(15,23,42,.09)] backdrop-blur-md min-[880px]:hidden">
      <div class="flex items-baseline gap-2">
        <span class="text-[13px] font-semibold text-muted">压实度 K</span>
        <Transition name="value" mode="out-in">
          <b
            :key="kText"
            class="tnum text-[26px] leading-none"
            :class="result.ok ? (pass ? 'text-pass' : 'text-fail') : 'text-ink'"
          >{{ kText }}</b>
        </Transition>
      </div>
      <span
        class="rounded-full px-3 py-1 text-[13px] font-bold transition-colors duration-300"
        :class="result.ok ? (pass ? 'bg-pass-bg text-pass' : 'bg-fail-bg text-fail') : 'bg-canvas text-muted'"
      >{{ badgeText }}</span>
    </div>
  </Transition>

  <!-- 提示 -->
  <Transition name="toast">
    <div
      v-if="toast"
      class="toast-pos fixed bottom-21 left-1/2 z-60 flex items-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-[13.5px] whitespace-nowrap text-white shadow-lg min-[880px]:bottom-6"
      role="status"
    >
      <svg v-if="toastIcon === 'ok'" class="h-4 w-4 text-[#5eead4]" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <svg v-else class="h-4 w-4 text-red-300" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
      {{ toast }}
    </div>
  </Transition>
</template>
