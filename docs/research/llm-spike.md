# Research spike: an in-browser LLM for Ask mode (P8.1, #111)

Date: 2026-12-20. The outcome is recorded in [ADR 0012](../adr/0012-in-browser-llm-for-ask-mode.md).

Question: what is the smallest setup that turns English questions into correct filter settings in the browser, fast enough on a normal laptop, with no server (ADR 0002)?

Owner decisions this spike works within: the model runs in the browser, it **only sets filters** and confirms in one sentence, it keeps **multi-turn context**, questions are in **English**, and numbers always come from the dashboard, never from the model.

## Setup

- Machine: MacBook Pro, Apple M5, 16 GB unified memory, macOS (Darwin 27.2).
- Browser: Google Chrome 159.0.8154.112, **headless** through Playwright 1.66.1. WebGPU works headless on macOS without extra flags (adapter `apple metal-3`); the runner still passes `--enable-unsafe-webgpu --ignore-gpu-blocklist`.
- Runtimes: `@mlc-ai/web-llm` 0.2.89 (MLC/TVM, WebGPU, XGrammar) and `@huggingface/transformers` 4.3.2 (ONNX Runtime Web, WebGPU or WASM).
- Data: the synthetic dictionaries from `uv run python -m pipeline build` (`countries.json`, `health.json`). Nothing from the repo is sent anywhere. Only public packages and model files are downloaded.
- Eval: 26 English cases in `site/spikes/llm/cases.js`: 19 single-turn and 7 follow-ups with history (e.g. "now only men", "what about Canada instead?", "start over"). A case passes only if the **whole resulting filter state** matches. Each set must be equal, and range bounds must fall inside a tolerance (e.g. "under 10" accepts max 9–10). This is a stricter score than per-field accuracy. The full P8.3 eval set (#113) will replace it.
- Settings: temperature 0, `max_tokens` 200, one unscored warm-up call per run (it compiles shaders and the grammar), and the model in a **Web Worker** (`CreateWebWorkerMLCEngine`), the same shape P8.5 will use.
- Caveat: other agents were running test suites on the same Mac during the runs. Treat latency as indicative (± ~2×); accuracy at temperature 0 does not depend on load. The finalist was re-timed on a quieter machine (see "Latency").

### Prompt and output formats

The system prompt (~850 tokens with the few-shot turns) lists the fields with every allowed value. It gives the countries as `ISO3=Name` and the health labels grouped as in `health.json`, plus a few vocabulary rules ("IBD" = three labels; adults = age ≥ 18; "under N" = max N). Three few-shot turns (France/Italy, hypertension, BMI < 25 + clear) are deliberately unlike the eval questions. The current filter state goes into every user message as JSON. Earlier turns go in as user/assistant pairs, with the assistant turn being the JSON the model produced.

We compared two output formats, both constrained by a JSON schema whose enums come from the dictionaries, so the model **cannot** produce an unknown field or value:

- **patch**: one object, one optional key per field (`{"sex": ["male"], "age_years": {"min": 40, "max": 60}, "reply": "…"}`). A list replaces the field.
- **ops**: an ordered list of operations (`{"ops": [{"op": "add", "field": "health_label", "values": […]}, {"op": "range", …}, {"op": "clear", …}, {"op": "reset"}], "reply": "…"}`).

A third variant, **+hints**, adds one deterministic line to the user message. It lists the dictionary values whose name or a generic alias occurs in the question (`Matched values …: country_iso3: USA; health_label: Crohn's disease`). This is a prototype of the P8.4 "vocabulary hints". The alias table is small and was written next to the eval questions, so treat the +hints gain as an upper bound until the P8.3 set measures it.

## Results: WebLLM, models

All runs are grammar-constrained, at temperature 0, and in a Web Worker. "Exact" counts cases out of 26 where the whole resulting filter state was right. The size is the Hugging Face repo total. VRAM is WebLLM's own `vram_required_MB` estimate for the `q4f16_1` build (an estimate, not a measurement).

| Model (`*-q4f16_1-MLC`) | Download | VRAM est. | patch | patch +hints | ops | ops +hints |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5-0.5B-Instruct | 290 MB | 0.9 GB | 10 | 11 | 4 | 5 |
| Qwen3-0.6B | 352 MB | 1.4 GB | – | 15 | 4 | 3 |
| Qwen3.5-0.8B | 447 MB | 1.6 GB | 11 | – | 12 | – |
| Llama-3.2-1B-Instruct | 705 MB | 0.9 GB | 10 | 9 | 10 | 12 |
| Qwen2.5-1.5B-Instruct | 880 MB | 1.6 GB | 12 | 16 | 9 | 10 |
| Qwen3-1.7B | 984 MB | 2.0 GB | 14 | 17 | 11 | 16 |
| Qwen3.5-2B | 1,083 MB | 2.2 GB | 18 | **22** | 11 | 14 |
| Qwen2.5-3B-Instruct | 1,748 MB | 2.5 GB | 15 | 18 | 15 | 19 |
| Llama-3.2-3B-Instruct | 1,817 MB | 2.3 GB | 12 | – | 16 | – |
| **Qwen3-4B** | 2,279 MB | 3.4 GB | 19 | 21 | **24** | **24** |

Without constraints (ops format), Qwen3-4B still scores 24/26 and 26/26 outputs parse. Qwen3-1.7B (ops +hints) drops from 16 to 11, and only 19/26 outputs are even parseable JSON. **The grammar matters for small models**, and it also guarantees that every value comes from the dictionaries.

### Latency (warm, quiet machine)

Medians are over the 26 cases on the M5. Prompt ≈ 860–980 tokens; completion ≈ 25–40 tokens.

| Model, format | Exact | Median | p90 | Prefill tok/s | Decode tok/s | Warm load | First call |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3-0.6B, patch +hints | 15 | 0.73 s | 0.87 s | 1,955 | 89 | 0.7 s | 1.4 s |
| Qwen3-1.7B, patch +hints | 17 | 1.29 s | 1.53 s | 896 | 63 | 1.0 s | 2.7 s |
| Qwen2.5-1.5B, patch +hints | 16 | 1.44 s | 1.93 s | 920 | 44 | 0.8 s | 2.0 s |
| Qwen2.5-3B, patch +hints | 18 | 2.59 s | 3.00 s | 458 | 30 | 1.5 s | 2.1 s |
| **Qwen3-4B, ops** | **24** | **4.09 s** | **4.67 s** | 338 | 30 | 1.7 s | 2.9 s |
| Qwen3.5-2B, patch +hints | 22 | 5.30 s | 6.63 s | 399 | 27 | 1.4 s | 10.5 s |

Under load from the other agents, the same runs were up to 2× slower; one Qwen3-4B run had a 7.0 s median. Things to note:

- **Prefill dominates.** For Qwen3-4B, ~980 prompt tokens at ~340 tok/s is ~2.9 s of the 4.1 s. A shorter prompt is the cheapest speed-up. For example, list only the countries that the hint pass matched instead of all of them.
- **No KV reuse across turns was observed.** In one growing conversation (3 follow-ups), each call re-prefilled the whole prompt (Qwen3-4B: 3.7 s → 3.8 s → 4.3 s; `prompt_tokens` 953 → 999 → 1045). Follow-ups cost the same as first questions, and they grow with history, so cap the history at a few turns.
- **Qwen3.5 is slow on WebGPU** (prefill ~400 tok/s at 2B, and a 10 s first call). Its hybrid attention is less optimised in WebLLM than plain Qwen3.
- The **first call** after load compiles the shaders and the grammar (1.4–10 s). Run a hidden warm-up call right after load.
- A constrained run can still return invalid JSON when it hits `max_tokens` in a repetition loop (Qwen3-1.7B ops 24/26 valid, Qwen3.5-0.8B ops 21/26). Check `finish_reason === 'length'` and treat that as a failure.
- Qwen3 / Qwen3.5 put an empty `<think>\n\n</think>` before the JSON even with `extra_body: { enable_thinking: false }` and a schema. Strip it before `JSON.parse`.

### Cold load (first visit, download)

Measured on a fast connection (roughly 50–80 MB/s), with a fresh browser profile: Qwen2.5-0.5B 10.6 s, Qwen3.5-0.8B 9.9 s, Llama-3.2-1B 13.7 s, Qwen2.5-1.5B 17.2 s, Qwen3-1.7B 21.6 s, Qwen3.5-2B 35.7 s, Qwen2.5-3B 41.4 s, Qwen3-4B ~46 s. Download time scales with size. On a 50 Mbit/s home line, Qwen3-4B (2.3 GB) takes **about 6 minutes**, Qwen3-1.7B about 2.5 minutes. The UI must ask before downloading, show the size and progress, and allow cancel (P8.2). After that the model loads from the browser cache in 1–3 s.

### Format: patch vs ops

- Small models do better with **patch** (one object). With **ops** they often drop the second entity or invent operations.
- Qwen3-4B does better with **ops** (24 vs 19). Explicit `add` fixes the follow-up "also add healthy controls", which with patch needs the model to copy the current list.
- XGrammar enforces the schema's property order. With patch, a model that writes `health_label` first can no longer add `country_iso3`, which comes earlier in the schema. Ops lists have no such order.
- Common errors in every model: dropping one of two entities ("Crohn's disease patients from the USA"), mapping "IBD" to one label instead of three, inventing a range nobody asked for (an age range on "Samples from Africa"), and "start over" read as clearing some fields instead of `reset`.

## Runtimes

| | WebLLM (`@mlc-ai/web-llm` 0.2.89) | transformers.js (`@huggingface/transformers` 4.3.2) |
| --- | --- | --- |
| Engine | MLC/TVM, models compiled ahead of time to WebGPU kernels (one `.wasm` model library per model) | ONNX Runtime Web, generic ONNX graphs |
| Backends | WebGPU only | WebGPU, or WASM (CPU) |
| Structured output | **Yes**: `response_format: { type: 'json_object', schema }` with XGrammar. Grammar-constrained decoding, so the output always parses and matches the schema (enums included) | **No** JSON-schema or grammar decoding in 4.3.2 (grep of the dist: no `json_schema`/`grammar`/`response_format`). Only a generic `LogitsProcessor` hook, so you would have to write your own constrained decoder or parse free text and retry |
| API | OpenAI-style `engine.chat.completions.create({ messages, response_format, temperature })`, with streaming and `usage` (prefill/decode tokens/s) | `pipeline('text-generation', id, { device, dtype })` takes chat messages |
| Worker | First-class: `CreateWebWorkerMLCEngine(new Worker(...), modelId)` + `WebWorkerMLCEngineHandler` in the worker (used in this spike). A Service Worker engine is also available | Works in a worker, but you write the message protocol yourself |
| Cache | `appConfig.cacheBackend`: `cache` (Cache API, default and best tested), `indexeddb` or `opfs`. `hasModelInCache(id)` and `deleteModelAllInfoInCache(id)` are exported | Browser Cache API (`env.useBrowserCache`) |
| JS size (minified, gzip) | **~2.1 MB** per bundle, because the tokenizer and XGrammar wasm are inlined as base64. The worker bundle is ~2.2 MB and a main-thread import of `CreateWebWorkerMLCEngine` pulls the same module | ~0.17 MB JS, plus the ONNX Runtime wasm fetched at run time (**3.7 MB** gzip plain, **6.6 MB** gzip for the JSEP/asyncify build used with WebGPU), by default from cdn.jsdelivr.net |
| Model files | `mlc-ai/*-MLC` repos on Hugging Face + model library `.wasm` from `raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs` (pinned by package version, `v0_2_87/base`) | `onnx-community/*` repos on Hugging Face |

RUNTIME_RESULTS

## Browser support (WebGPU, December 2026)

Sources: [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status) (edited 2026-10-02) and [caniuse WebGPU](https://caniuse.com/webgpu) (usage data from November 2026, ~88% of global users).

| Browser | WebGPU |
| --- | --- |
| Chrome / Edge, macOS, Windows x64, ChromeOS | yes, since 113 |
| Chrome / Edge, Windows on ARM | behind a flag |
| Chrome, Linux | Intel Gen12+ since 144, NVIDIA on Wayland since 147; other GPUs behind a flag |
| Chrome, Android 12+ | yes (Qualcomm, ARM, Intel since 121); some GPUs pending |
| Safari 26 (macOS Tahoe, iOS/iPadOS 26) | on by default (caniuse marks macOS as "partial") |
| Firefox, Windows | yes, since 141 |
| Firefox, macOS Apple Silicon | yes, since 145 (macOS 26+) / 147 (all) |
| Firefox, Linux and Android | no (Nightly / flag only) |

WebGPU alone is not enough. The device also needs the VRAM (WebLLM's `vram_required_MB`: ~0.9 GB for a 0.5B model, ~1.6–2.3 GB for 1.5–2B models) and must support `shader-f16` for the `q4f16` builds (otherwise use the larger `q4f32` builds). Phones and older integrated GPUs will often fail or be slow.

### Fallback when WebGPU is missing

FALLBACK_RESULTS

## Weight hosting

- **Hugging Face CDN (default).** Free, global CDN, and what both runtimes do out of the box. WebLLM also fetches the model library `.wasm` from `raw.githubusercontent.com`, so "HF" in practice means **HF + GitHub raw**. Both hosts must be reachable (and allowed in any future CSP `connect-src`). The library build is tied to the WebLLM version (`v0_2_87/base`), so pin the package version and change it deliberately.
- **Our S3 bucket (later option).** We control availability and versions, and can serve on our own domain. Costs: storage of ~1 GB per model (cheap) and **egress** of ~1 GB per first-time user per model. That is the real cost and grows with users; CloudFront in front helps. It needs CORS for the site origin and a mirror of both the `*-MLC` repo and the model library. WebLLM supports this with a custom `appConfig.model_list` entry (`model`, `model_lib` URLs).
- **Privacy is the same either way.** The browser only downloads public model files. User questions, filter state and data never leave the browser: generation runs locally in the worker. The host only sees a normal file request (IP address, user agent), as for any CDN asset.

## Notes for P8.5 (LLM worker)

```ts
// ask.worker.ts — lazy chunk, only imported when the user opts in
import { WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm'
const handler = new WebWorkerMLCEngineHandler()
self.onmessage = (msg) => handler.onmessage(msg)

// main thread, after the user clicked "Download model (2.3 GB)"
const { CreateWebWorkerMLCEngine, hasModelInCache } = await import('@mlc-ai/web-llm')
const MODEL = 'Qwen3-4B-q4f16_1-MLC'
const engine = await CreateWebWorkerMLCEngine(
  new Worker(new URL('./ask.worker.ts', import.meta.url), { type: 'module' }),
  MODEL,
  { initProgressCallback: ({ progress, text }) => setProgress(progress, text) },
)
const res = await engine.chat.completions.create({
  messages, // system + few-shot + last few turns + user (current state + hints + question)
  temperature: 0,
  max_tokens: 200,
  response_format: { type: 'json_object', schema: JSON.stringify(intentSchema) },
  extra_body: { enable_thinking: false },
})
const choice = res.choices[0]
if (choice.finish_reason === 'length') throw new Error('truncated')
const text = choice.message.content.replace(/^\s*<think>[\s\S]*?<\/think>/, '') // Qwen3 emits an empty think block
const intent = validateIntent(JSON.parse(text)) // P8.4 validator: never trust the model output
```

- **Feature detection before showing Ask mode:**
  - `navigator.gpu` exists;
  - `await navigator.gpu.requestAdapter()` is not null;
  - `adapter.features.has('shader-f16')` is true (needed by the `q4f16` builds; WebLLM otherwise throws a `shader-f16` error);
  - optionally, `adapter.limits.maxBufferSize` / `maxStorageBufferBindingSize` are big enough.

  Hide the feature on any failure, including a failed `CreateWebWorkerMLCEngine` (out of memory).
- **Cache:** weights go to Cache Storage under the site origin, so they survive reloads and are shared by all tabs. Use `hasModelInCache(MODEL)` to show "ready" instead of the download prompt, and `deleteModelAllInfoInCache(MODEL)` for a "Remove model" button. Browsers may evict the cache under storage pressure; call `navigator.storage.persist()` after the download.
- **Warm-up:** after load, run one hidden completion. The first call compiles shaders and the grammar (3–10 s).
- **One request at a time:** the engine is single-stream. Queue questions, and disable the input while a question is running. `engine.interruptGenerate()` cancels.
- **Schema size:** the grammar is compiled per request from the schema string. Keep the schema stable (build it once from the lookups) so the compile is cached.
- **Prompt length drives latency:** ~1k tokens ≈ 3 s of prefill on Qwen3-4B. Send only the last 2–3 turns, and consider sending only the countries/labels matched by the hint pass in place of the full lists.
- **Version pinning:** the model library URL is part of the WebLLM release (`v0_2_87/base` in 0.2.89). Upgrade WebLLM and the model deliberately, together.
- **Testing:** headless Chrome on macOS has WebGPU (no flags needed), so an opt-in Playwright test can run the real model locally. CI runners have no GPU, so unit tests should mock the engine (`chat.completions.create`) and the real-model eval stays a local or manual job.

## How to reproduce

```sh
uv run python -m pipeline build              # synthetic lookups into site/public/data
cd site/spikes/llm && npm install            # own package.json; NOT part of the site build
node run.mjs webllm Qwen2.5-1.5B-Instruct-q4f16_1-MLC --fresh --load-only   # cold load (download)
node run.mjs webllm Qwen2.5-1.5B-Instruct-q4f16_1-MLC                       # warm load + 26 cases
node run.mjs webllm Qwen2.5-1.5B-Instruct-q4f16_1-MLC --format=ops --hints  # variants
node run.mjs webllm Qwen2.5-1.5B-Instruct-q4f16_1-MLC --unconstrained
node run.mjs transformers onnx-community/Qwen2.5-0.5B-Instruct                         # WebGPU
node run.mjs transformers onnx-community/Qwen2.5-0.5B-Instruct --device=wasm --dtype=q4  # CPU
node rescore.mjs                               # re-score stored outputs after editing cases.js
```

`run.mjs` bundles the bench page with esbuild, serves it with the lookups on `127.0.0.1:4711`, and drives installed Google Chrome (`--channel=chromium` for Playwright's own build; `--headed` to watch). The browser profile, and with it the model cache, and the JSON results go to `$SPIKE_OUT` (default `$TMPDIR/gutmap-llm-spike`), never into the repo.
