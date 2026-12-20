// The in-browser model behind Ask (issue #115, ADR 0012). Change the model here, and only
// here; WebLLM and the model library are pinned together (`@mlc-ai/web-llm` 0.2.89 serves the
// `v0_2_87` libraries), so upgrade them deliberately.

export interface AskModelInfo {
  /** WebLLM `model_id` (one of `prebuiltAppConfig.model_list`). */
  id: string
  /** The Hugging Face repo WebLLM downloads from (its Cache Storage key). */
  url: string
  /** Download size in bytes (the repo total), shown before the user agrees to it. */
  sizeBytes: number
  /** WebLLM's `vram_required_MB` estimate. */
  vramMB: number
}

export const ASK_MODELS = {
  'Qwen3-4B-q4f16_1-MLC': {
    id: 'Qwen3-4B-q4f16_1-MLC',
    url: 'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC',
    sizeBytes: 2_279e6,
    vramMB: 3432,
  },
  'Qwen3.5-2B-q4f16_1-MLC': {
    id: 'Qwen3.5-2B-q4f16_1-MLC',
    url: 'https://huggingface.co/mlc-ai/Qwen3.5-2B-q4f16_1-MLC',
    sizeBytes: 1_083e6,
    vramMB: 2246,
  },
} as const satisfies Record<string, AskModelInfo>

export type AskModelId = keyof typeof ASK_MODELS

/** The model Ask uses (chosen with the eval, see docs/research/llm-spike.md). */
export const ASK_MODEL_ID: AskModelId = 'Qwen3-4B-q4f16_1-MLC'

/** Most tokens of one answer; a longer answer is a failure (a repetition loop). */
export const ASK_MAX_TOKENS = 200

/** Devices reporting less memory than this (GB, `navigator.deviceMemory`) are not offered Ask. */
export const ASK_MIN_DEVICE_MEMORY_GB = 4
