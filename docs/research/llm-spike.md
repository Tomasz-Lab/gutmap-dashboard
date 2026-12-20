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
- Settings: temperature 0, `max_tokens` 200, one unscored warm-up call per run (it compiles shaders and the grammar), and the model in a **Web Worker** (`CreateWebWorkerMLCEngine`). For the app shape, see the P8.5 notes.
- Caveat: other agents were running test suites on the same Mac during the runs. Treat latency as indicative (± ~2×); accuracy at temperature 0 does not depend on load. The finalist was re-timed on a quieter machine (see "Latency").

### Prompt and output formats

The prompt (~860 tokens for patch, ~980 for ops, including the few-shot turns) lists the fields with every allowed value. It gives the countries as `ISO3=Name` and the health labels grouped as in `health.json`, plus a few vocabulary rules ("IBD" = three labels; adults = age ≥ 18; "under N" = max N). Three few-shot turns (France/Italy, hypertension, BMI < 25 + clear) are deliberately unlike the eval questions. The current filter state goes into every user message as JSON. Earlier turns go in as user/assistant pairs, with the assistant turn being the JSON the model produced.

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
| **Qwen3-4B, ops** | **24** | **4.09 s** (7.0 s in a second run) | **4.67 s** (8.2 s) | 338 (241) | 30 (14) | 1.7 s | 2.9 s (7.4 s) |
| Qwen3.5-2B, patch +hints | 22 | 5.30 s | 6.63 s | 399 | 27 | 1.4 s | 10.5 s |

Run-to-run noise is large. Two Qwen3-4B runs at the same low CPU load (load average ~2) gave 4.1 s and 7.0 s medians, probably from GPU work by other processes. Under load from other agents, runs were up to 2× slower. Read latency as a range. Things to note:

- **Prefill dominates.** For Qwen3-4B, ~980 prompt tokens at ~340 tok/s is ~2.9 s of the 4.1 s. A shorter prompt is the cheapest speed-up. For example, list only the countries that the hint pass matched instead of all of them.
- **No KV reuse across turns was observed in our probe.** In one growing conversation (3 follow-ups), each call re-prefilled the whole prompt (Qwen3-4B: 3.7 s → 3.8 s → 4.3 s; `prompt_tokens` 953 → 999 → 1045). The probe stripped the `<think></think>` block from the assistant turns, so the history no longer matched what the engine generated, and that alone may have prevented reuse. P8.5 should retry with the raw assistant text. Until then, assume follow-ups cost as much as first questions and grow with the history, so cap the history at a few turns.
- **Qwen3.5 is slow in WebLLM** (prefill ~400 tok/s at 2B, slower than Qwen2.5-3B, and a 10 s first call). We observed this but did not find the cause; the different (hybrid) architecture is a likely suspect.
- The **first call** after load compiles the shaders and the grammar (1.4–10 s). Run a hidden warm-up call right after load.
- A constrained run can still return invalid JSON when it hits `max_tokens` in a repetition loop (Qwen3-1.7B ops 24/26 valid, Qwen3.5-0.8B ops 21/26). Every such case hit the 200-token limit in a loop (e.g. `"unknown", "unknown", …`). Check `finish_reason === 'length'` and treat that as a failure.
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
| JS size (minified, gzip) | **~2.1 MB** per bundle, because the tokenizer and XGrammar wasm are inlined as base64. The package is one module and does not tree-shake: the worker bundle is 2.18 MB, and a main-thread import of only `CreateWebWorkerMLCEngine` is 2.13 MB. That is ~4.3 MB if both import it; running `CreateMLCEngine` in our own worker ships it once | ~0.17 MB JS, plus the ONNX Runtime wasm fetched at run time (**3.7 MB** gzip plain, **6.6 MB** gzip for the JSEP/asyncify build used with WebGPU), by default from cdn.jsdelivr.net |
| Model files | `mlc-ai/*-MLC` repos on Hugging Face + model library `.wasm` from `raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs` (pinned by package version, `v0_2_87/base`) | `onnx-community/*` repos on Hugging Face |

### Measured: transformers.js vs WebLLM on the same small models

Free-text output, parsed with a brace matcher; patch format + hints; WebGPU unless noted. For Qwen3, `tokenizer_encode_kwargs: { enable_thinking: false }` must be passed. Without it the chat template thinks, and the first run used up `max_new_tokens` on reasoning (2/26).

| Runtime, model, dtype | Download | Parseable | Exact | Median | Warm load |
| --- | ---: | ---: | ---: | ---: | ---: |
| transformers.js, Qwen3-0.6B-ONNX, q4f16 | 570 MB | 26 | 13 | 0.80 s | 1.6 s |
| WebLLM, Qwen3-0.6B, q4f16_1 (constrained) | 352 MB | 25 | 15 | 0.73 s | 0.7 s |
| transformers.js, Qwen2.5-0.5B-Instruct, q4 | 787 MB | 26 | 7 | 1.16 s | – |
| transformers.js, Qwen2.5-0.5B-Instruct, q4f16 | 483 MB | 8 | 0 | 3.7 s | 13 s (cold) |
| WebLLM, Qwen2.5-0.5B-Instruct, q4f16_1 (constrained) | 290 MB | 26 | 11 | 0.76 s | 0.7 s |

At 0.5–0.6B the two runtimes are close in speed. The Qwen2.5-0.5B **q4f16 ONNX** build produced garbage on WebGPU (repetition, broken JSON), while its q4 build and the WebLLM build of the same model were sane, so that one export looks broken. The deciding differences are elsewhere:

- WebLLM constrains the output to the schema, so values always come from the dictionaries. transformers.js needs a parse–validate–retry loop.
- WebLLM has a ready worker engine with progress and cache helpers.
- WebLLM has prebuilt and tested 1.7B–4B builds; the 4B is the one accurate enough.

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

**WASM (CPU), transformers.js, Qwen2.5-0.5B-Instruct q8 (512 MB): median 17.3 s per question (p90 18.7 s), 25/26 parseable, 4/26 exact.**

ONNX Runtime runs single-threaded here, because multi-threaded WASM needs `SharedArrayBuffer`. That needs COOP/COEP headers, which GitHub Pages cannot send (our local server did not send them either, matching production). Prefill of ~860 prompt tokens on one CPU core dominates. A 0.5B model is also far too inaccurate. WebLLM has no CPU backend at all.

**Recommendation: no CPU fallback. Hide Ask mode when WebGPU is not usable**, with a one-line note on which browsers support it. The filter panel is the fallback, and it works everywhere.

## Weight hosting

- **Hugging Face CDN (default).** Free, global CDN, and what both runtimes do out of the box. The browser contacts `huggingface.co`, which redirects weight files to its CDN (`*.hf.co`, e.g. `us.aws.cdn.hf.co`). WebLLM also fetches the model library `.wasm` from `raw.githubusercontent.com`, and transformers.js fetches ONNX Runtime from `cdn.jsdelivr.net` unless it is self-hosted. So "HF" in practice means **HF + its CDN + GitHub raw**. All must be reachable (and allowed in any future CSP `connect-src`). The library build is tied to the WebLLM version (`v0_2_87/base`), so pin the package version and change it deliberately.
- **Our S3 bucket (later option).** We control availability and versions, and can serve on our own domain. Costs: storage of ~1 GB per model (cheap) and **egress** of ~1 GB per first-time user per model. That is the real cost and grows with users; CloudFront in front helps. It needs CORS for the site origin and a mirror of both the `*-MLC` repo and the model library. WebLLM supports this with a custom `appConfig.model_list` entry (`model`, `model_lib` URLs).
- **Privacy is the same either way.** The browser only downloads public model files. User questions, filter state and data never leave the browser: generation runs locally in the worker. The host only sees a normal file request (IP address, user agent), as for any CDN asset.

## Notes for P8.5 (LLM worker)

The spike used WebLLM's own worker pair (`CreateWebWorkerMLCEngine` on the main thread + `WebWorkerMLCEngineHandler` in the worker). That imports the 2.1 MB package on **both** sides. For the app, run the engine inside our own worker and talk to it with a small protocol (`load`, `progress`, `ask`, `answer`, `cancel`), the same pattern as the data worker (`docs/architecture.md`). Then the main thread never imports `@mlc-ai/web-llm`:

```ts
// ask.worker.ts: lazy chunk, created only after the user opts in
import { CreateMLCEngine, hasModelInCache } from '@mlc-ai/web-llm'
const MODEL = 'Qwen3-4B-q4f16_1-MLC'
const engine = await CreateMLCEngine(MODEL, {
  initProgressCallback: ({ progress, text }) => postMessage({ type: 'progress', progress, text }),
})
// on { type: 'ask', messages }:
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

## P8.5 / P8.3: the full eval set with the production worker (#115, #117)

Date: 2026-12-20. Same Mac (Apple M5, 16 GB) and Chrome 159 headless. This time the model runs in the app's own worker (`site/src/features/ask/llm/`), with the production prompt (`prompt.ts`), the P8.4 schema and validator, and the panel's `buildRequest`, through `toEvalModel` + `runEval`. The eval set is the full #113 set: 102 single-turn questions and 20 conversations (62 turns), on the synthetic dictionaries. Settings: temperature 0, `max_tokens` 200, a hidden warm-up after load, and one request at a time. Run it with `node site/src/features/ask/eval/real/run.mjs <modelId>` (see `docs/architecture.md`, "Ask: LLM worker").

**Held-out split.** `eval/holdout.ts` holds out every fifth question and conversation (s005, s010, …, s100; m05, m10, m15, m20). That is 20 single-turn questions and 4 conversations with 13 turns, about 20% of the set. Prompt rules were written against failures in the other 82 questions and 49 turns. The split was not blind, though: the run logs printed every failure, held-out ones included, while tuning. So the held-out score is a weaker guard against overfitting than a truly blind split. The prompt examples are the same five as in the baseline, and none of them comes from the eval set.

Targets (owner-delegated, #117): single-turn exact ≥ 85%, per-turn exact ≥ 75%, invalid output ≤ 2%.

| Model, prompt | Single exact (full) | Single, held-out | Per-turn exact (full) | Per-turn, held-out | Conversations | Invalid (single / turns) | Median / p90 | Download |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3.5-2B, v1 (baseline) | 67/102 (65.7%) | 12/20 | 26/62 (41.9%) | 7/13 | 6/20 | 2.9% / 19.4%¹ | 2.0 / 2.6 s | 1.08 GB |
| Qwen3.5-2B, v3 | 64/102 (62.7%) | 8/20 | 36/62 (58.1%) | 7/13 | 10/20 | 5.9% / 4.8% | 2.4 / 3.4 s | 1.08 GB |
| Qwen3-4B, v1 (baseline) | 83/102 (81.4%) | 17/20 | 41/62 (66.1%) | 5/13 | 11/20 | 2.0% / 1.6% | 3.4 / 4.2 s | 2.28 GB |
| Qwen3-4B, v2 | 93/102 (91.2%) | 17/20 | 47/62 (75.8%) | 5/13 | 12/20 | 0% / 0% | 4.1 / 5.0 s | 2.28 GB |
| Qwen3-4B, v3 | 94/102 (92.2%) | 17/20 | 54/62 (87.1%) | 9/13 | 16/20 | 0% / 0% | 4.3 / 5.3 s | 2.28 GB |
| **Qwen3-4B, v5 (final)** | **95/102 (93.1%)** | **18/20 (90.0%)** | **54/62 (87.1%)** | **6/13 (46.2%)** | **16/20** | **0% / 0%** | **4.1 / 4.8 s** | **2.28 GB** |

¹ Inflated by a bug that v2 fixed: after a failed turn, the history held an empty assistant message, which WebLLM rejects, so the rest of the conversation failed.

On the tuning part, Qwen3-4B v5 scores 77/82 (93.9%) single-turn and 48/49 (98.0%) per turn. Load from cache takes 8–9 s, including the warm-up. A cold load (download) was ~45 s on a fast connection. Qwen3.5-2B was run on v1 and v3 only, because it was far from the targets both times.

**Decision: Qwen3-4B stays the default (`ASK_MODEL_ID`), as in ADR 0012.** It is the only model that meets all three targets on the full set. Qwen3.5-2B, the smaller candidate, misses all three. Its invalid output comes from answers cut off in repetition loops.

On held-out data, Qwen3-4B scores 90% single-turn, above the target. **Per turn it is weak: 6/13.** The held-out turns are only 4 conversations, and errors cascade: m10, m15 and m20 each fail from one misread turn onwards ("except the UK" after "Europe"; "except healthy people" leaves out `control`; "only COVID-19" after infections). So the per-turn number generalises less well than the full-set 87% suggests. Read it as "follow-ups usually work, and they are the weak spot". The panel shows what was applied and has Undo. More conversations in the eval set (#117) would give a firmer number.

v4 and v5 were prompted by a manual check in the real panel, not by eval failures. There, "Healthy women from Germany over 60" dropped "healthy", and "now only men" after it cleared Sex. Both are fixed in v5. The held-out per-turn score fell from 9/13 (v3) to 6/13 (v4/v5) while the full and tuning scores rose, which may be noise at n = 13.

What changed between prompts (all general rules, no eval paraphrases):

- **v2, deterministic pre-matching** (`namedValues` in `intent/hints.ts`). Word n-grams of the question (longest first, with a plural `s` dropped) are matched against the dictionary names and aliases. The result goes to the model as `Named in the question (exact values to use): "ibd" -> health: Crohn's disease | ulcerative colitis | inflammatory bowel disease; …`. Because the model copies the values, this fixed most health-synonym errors ("IBD" → one label, "Diabetics" → obesity). "healthy" maps to healthy + control.
- **v2, study names without the year.** "SynthStudy12" matches `SynthStudy12_2023` when only one study has that base. This is a vocabulary alias, so the validator accepts it too.
- **v2, `maxItems` on every value list** (the number of dictionary values). Before, "COVID-19 samples" looped as `"inflammatory bowel disease", "inflammatory bowel disease", …` until `max_tokens`. That is the invalid output the spike also saw.
- **v2, rules** for range directions ("under N" → max N), "including unknown", "with a known X", and age words without a health filter.
- **v3, follow-up rules.** "and / also / plus X" → add; "X instead / make it X" → replace only that field; "only X" → set.
- **v4, named values of the current question only**, in the last user message next to the question rather than in the system prompt. Names from earlier turns ("women" next to "men") confused follow-ups.
- **v5, earlier turns in the same shape as the question** (`Question: …`).

Remaining single-turn errors in Qwen3-4B v5 (7 of 102):

- "C. diff infection": the alias is missing, so the model sets the whole infection group.
- "Preterm infants": the model sets a health label; the dataset uses age.
- "Everyone except healthy people": excludes `healthy` but not `control`.
- "Over 60, including samples with unknown age" and "Samples with a known BMI": the unknown handling is wrong.
- "BMI below 20": the model adds the data minimum as a lower bound.
- "American adults with at least 20M reads": the model adds a sex filter nobody asked for.

All are visible in the panel: the dashboard confirms what it applied, and Undo restores the filters.

**Not measured here:** KV-cache reuse across turns. The app sends the model's raw answer (without the think block) as history; the spike's open question on reuse stays open, and the history stays capped at 6 turns (`ASK_HISTORY_TURNS`).
