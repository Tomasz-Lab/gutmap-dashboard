# 0012. Ask mode runs Qwen3-4B with WebLLM on WebGPU in a worker, with schema-constrained output

- Status: accepted
- Date: 2026-12-20

## Context

Phase 8 adds Ask mode: a researcher types an English question ("healthy adults in Europe", then "now only men") and the dashboard sets the filters. The owner decided (2026-12-20) that:

- the model runs **in the browser** (no server, ADR 0002);
- it **only sets filters** and confirms in one sentence;
- it keeps **multi-turn context**;
- numbers always come from the dashboard, never from the model;
- the filter panel keeps working side by side.

The owner delegated the remaining choices (runtime, model, fallback, weight hosting) to the orchestrating session, which accepted the recommendation of this spike (#111). The measurements, method and raw numbers are in [`docs/research/llm-spike.md`](../research/llm-spike.md). The prototype is in `site/spikes/llm/`.

Forces:

- Accuracy matters more than speed: a wrong filter silently gives a wrong sample set.
- The model must never produce a field or value that is not in the dictionaries.
- The download is large and paid for by every user once, so it must be opt-in.
- The main bundle must stay small (CLAUDE.md "Performance matters").

## Options considered

**Runtime**

1. **WebLLM** (`@mlc-ai/web-llm`, MLC/TVM, WebGPU).
   - Pros: JSON-schema **grammar-constrained decoding** (XGrammar) through an OpenAI-style API; a first-class Web Worker engine; prebuilt, quantised Qwen/Llama/Phi models; the fastest decode in our runs.
   - Cons: WebGPU only, with no CPU fallback; ~2.1 MB gzip of JS (the tokenizer and XGrammar wasm are inlined); the model library `.wasm` comes from GitHub raw and is tied to the package version.
2. **transformers.js** (`@huggingface/transformers` 4.3.2, ONNX Runtime Web, WebGPU or WASM).
   - Pros: small JS; CPU (WASM) fallback.
   - Cons: **no** JSON-schema or grammar decoding in 4.3.2 (free text + parse + retry). Without the grammar, small models often do not even produce parseable JSON: WebLLM Qwen3-1.7B unconstrained gave 19/26 parseable. ONNX Runtime wasm is 3.7–6.6 MB gzip. At 0.6B it matched WebLLM in speed (Qwen3-0.6B: 0.80 s vs 0.73 s; 13 vs 15/26 exact), but one ONNX export (Qwen2.5-0.5B q4f16) produced garbage on WebGPU. The CPU (WASM) path took a 17 s median per question with 4/26 exact (Qwen2.5-0.5B q8; see the research doc).
3. A server or hosted API — rejected by the owner (ADR 0002, privacy, cost).

**Model.** Exact whole-state match out of 26 cases, constrained, on an Apple M5; latency is warm and median:

| Model | Download | VRAM est. | Best exact | Median latency |
| --- | ---: | ---: | ---: | ---: |
| Qwen3-0.6B | 0.35 GB | 1.4 GB | 15 | 0.7 s |
| Qwen3-1.7B | 0.98 GB | 2.0 GB | 17 | 1.3 s |
| Qwen2.5-1.5B | 0.88 GB | 1.6 GB | 16 | 1.4 s |
| Qwen3.5-2B | 1.08 GB | 2.2 GB | 22 | 5.3 s |
| Qwen2.5-3B | 1.75 GB | 2.5 GB | 19 | 2.6 s |
| Llama-3.2-3B | 1.82 GB | 2.3 GB | 16 | ~4 s (under load) |
| **Qwen3-4B** | **2.28 GB** | **3.4 GB** | **24** | **4.1–7.0 s** |

Models under 2B parameters sit at 40–65% exact. Qwen3-4B is the only one above 90%, and it stays there with and without hints, and even without the grammar.

**Fallback without WebGPU**

1. transformers.js on WASM with a tiny model — too slow and too inaccurate to be useful (research doc).
2. **Hide Ask mode** behind a short explanation; the filter panel is unaffected.

**Weight hosting**

1. **Hugging Face CDN** (default `mlc-ai/*-MLC` repos) + GitHub raw for the model library — free and global.
2. Our own S3 (+ CloudFront) mirror — we control availability, but we pay egress per first-time user (~2.3 GB each).

## Decision

- **Runtime: WebLLM** (`@mlc-ai/web-llm`, exact version pinned). It runs in a dedicated **Web Worker** and is **lazy-loaded** only when the user opts in to Ask mode, never as part of the main bundle. Preferably `CreateMLCEngine` runs inside our own worker behind a small message protocol, so the main thread never imports `@mlc-ai/web-llm` and its ~2.1 MB gzip ships once, not twice.
- **Model: `Qwen3-4B-q4f16_1-MLC`** (Apache-2.0), with thinking disabled (`extra_body: { enable_thinking: false }`). The model id is one constant, so we can switch models without code changes. **Qwen3-1.7B** is the documented lighter alternative, if the P8.3 eval or owner feedback finds 2.3 GB / 3.4 GB too heavy.
- **Output:** always grammar-constrained with a JSON schema generated from the dictionaries (`response_format: { type: 'json_object', schema }`). Use an **ordered list of operations** (set / add / remove / range / clear / reset) plus a one-sentence `reply`. This is the P8.4 intent schema. Every output still goes through the P8.4 validator before it touches the filters.
- **Prompt:** the field list with values, a few vocabulary rules, 2–3 few-shot turns, the current filter state in every user message, and the deterministic **alias hints** from P8.4. Keep the history short: our probe saw no KV-cache reuse across turns.
- **Fallback:** if `navigator.gpu` is missing, the adapter request fails, the adapter lacks `shader-f16`, or loading fails, **hide Ask mode** and show a one-line explanation (which browsers support it). No CPU fallback.
- **Weights: Hugging Face CDN** (WebLLM default `prebuiltAppConfig`) for v0.3.0. The browser downloads only public model files; questions, filter state and data never leave the device. Self-hosting on S3 is a documented later option (custom `appConfig.model_list` entry with our `model` and `model_lib` URLs) and needs its own decision on egress cost.

## Consequences

- No server, no API keys, and no per-question cost. Privacy is strong: questions never leave the browser.
- A **2.3 GB one-time download** and ~3.4 GB of GPU memory. Ask mode must be explicit opt-in, with the size, progress, cancel and "remove model" (`deleteModelAllInfoInCache`) (P8.2). Low-memory and mobile devices may fail to load; P8.5 must catch that and fall back to hiding the feature.
- 4–7 s per question on a fast laptop GPU (Apple M5), and likely several times that on integrated GPUs, which we did not measure. The UI needs a "thinking" state. Prefill dominates, so a shorter prompt is the main speed lever.
- Ask mode works on Chrome/Edge (desktop, Android), Safari 26 and Firefox on Windows/macOS. It is hidden on Firefox Linux and on browsers or devices without WebGPU.
- ~2.1 MB gzip of WebLLM JS in a lazy worker chunk. That becomes ~4.3 MB if the main thread also imports the WebLLM client (`CreateWebWorkerMLCEngine`), because the package does not tree-shake. The main bundle and the bundle budget are unchanged.
- Availability depends on `huggingface.co`, its `*.hf.co` CDN (weights are redirected there) and `raw.githubusercontent.com` (model library). Pin the WebLLM version, because the model library URL (`v0_2_87/base`) is tied to it. A future CSP must allow these hosts in `connect-src`.
- Follow-ups:
  - P8.3: run the full eval set against Qwen3-4B and Qwen3-1.7B, and agree the target accuracy with the owner.
  - P8.4: ops-style intent schema and alias hints.
  - P8.5: the LLM worker, using the integration notes in the research doc.
  - Re-check the model choice when newer small Qwen builds ship in WebLLM.
