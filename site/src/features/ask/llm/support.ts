// Can this browser run the Ask model (issue #118)? Checked before anything is downloaded, on
// the main thread and without WebLLM: WebGPU, an adapter, `shader-f16` (the q4f16 builds need
// it) and, where the browser tells, enough memory. ADR 0012: there is no CPU fallback.
import { ASK_MIN_DEVICE_MEMORY_GB, type AskModelInfo } from './config'

export type SupportResult =
  | { supported: true }
  | {
      supported: false
      reason: 'no-webgpu' | 'no-adapter' | 'no-shader-f16' | 'low-memory'
      message: string
    }

/** Where Ask works, for the "not available" notice. */
export const SUPPORTED_BROWSERS =
  'It works in desktop Chrome or Edge 113+, Safari 26+, and Firefox 141+ on Windows (145+ on Apple silicon Macs), on a computer with a recent graphics chip.'

interface GpuLike {
  requestAdapter(options?: { powerPreference?: string }): Promise<{
    features: { has(feature: string): boolean }
  } | null>
}

export async function checkAskSupport(nav: Navigator = navigator): Promise<SupportResult> {
  const gpu = (nav as Navigator & { gpu?: GpuLike }).gpu
  if (!gpu)
    return {
      supported: false,
      reason: 'no-webgpu',
      message: `Ask runs a language model on your device and needs WebGPU, which this browser does not offer. ${SUPPORTED_BROWSERS}`,
    }
  let adapter: Awaited<ReturnType<GpuLike['requestAdapter']>> = null
  try {
    adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' })
  } catch {
    adapter = null
  }
  if (!adapter)
    return {
      supported: false,
      reason: 'no-adapter',
      message: `This browser has WebGPU, but no usable graphics adapter (it may be turned off or blocked). ${SUPPORTED_BROWSERS}`,
    }
  if (!adapter.features.has('shader-f16'))
    return {
      supported: false,
      reason: 'no-shader-f16',
      message: `Your graphics adapter does not support 16-bit shaders (shader-f16), which the model needs. ${SUPPORTED_BROWSERS}`,
    }
  const memory = (nav as Navigator & { deviceMemory?: number }).deviceMemory
  if (typeof memory === 'number' && memory < ASK_MIN_DEVICE_MEMORY_GB)
    return {
      supported: false,
      reason: 'low-memory',
      message: `This device reports ${memory} GB of memory; the model needs about ${ASK_MIN_DEVICE_MEMORY_GB} GB or more.`,
    }
  return { supported: true }
}

/**
 * True when all of the model's weights are in Cache Storage (WebLLM's `webllm/model` cache,
 * keyed by URL): its `tensor-cache.json` and every shard it lists, as WebLLM's own
 * `hasModelInCache` checks. A partial download (cancelled or failed) is not cached, so the user
 * is asked again before the rest is fetched. Checked without WebLLM, so the worker chunk is not
 * loaded before consent.
 */
export async function isModelCached(info: AskModelInfo): Promise<boolean> {
  try {
    if (typeof caches === 'undefined' || !(await caches.has('webllm/model'))) return false
    const cache = await caches.open('webllm/model')
    const base = new URL('resolve/main/', `${info.url}/`)
    const manifest = await cache.match(new URL('tensor-cache.json', base).href)
    if (!manifest) return false
    const { records } = (await manifest.json()) as { records?: { dataPath: string }[] }
    if (!Array.isArray(records) || records.length === 0) return false
    const keys = new Set((await cache.keys()).map((r) => r.url))
    return records.every((r) => keys.has(new URL(r.dataPath, base).href))
  } catch {
    return false
  }
}

/** A load error in words for users (out of GPU memory, a lost device, the network). */
export function explainLoadError(message: string, info: AskModelInfo): string {
  if (/shader-f16|f16/i.test(message))
    return `Your graphics adapter does not support 16-bit shaders (shader-f16), which the model needs. ${SUPPORTED_BROWSERS}`
  if (/out of memory|\boom\b|allocat|device (?:was )?lost|devicelost|buffer size/i.test(message))
    return `Your device ran out of graphics memory while loading the model (it needs about ${(info.vramMB / 1000).toFixed(1)} GB). Close other tabs or apps and try again, or use the filters.`
  if (/fetch|network|failed to load|quota/i.test(message))
    return `The model could not be downloaded (${message}). Check the connection and free disk space, then try again.`
  return message
}
