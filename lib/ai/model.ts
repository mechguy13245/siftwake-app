import { createHash } from 'node:crypto'
import { setImmediate as yieldToServer } from 'node:timers/promises'
import manifest from './model-manifest.json'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Tokenizer } from '@huggingface/tokenizers'
import * as ort from 'onnxruntime-web'

export const MODEL = 'MiniLM-L6-v2 · 751bff3'
const dir = join(process.cwd(), 'model-assets')
let cache: Promise<Awaited<ReturnType<typeof start>>> | undefined
async function readVerified(name: keyof typeof manifest) {
  const bytes = await readFile(join(dir, name))
  if (createHash('sha256').update(bytes).digest('hex') !== manifest[name])
    throw new Error('Incorrect local AI artifact')
  return bytes
}
async function start() {
  const [config, vocab, weights, wasm] = await Promise.all([
    readVerified('tokenizer_config.json'),
    readVerified('tokenizer.json'),
    readVerified('model_quantized.onnx'),
    readVerified('ort-wasm-simd-threaded.wasm'),
    readVerified('ort-wasm-simd-threaded.mjs'),
  ])
  const tokenizer = new Tokenizer(JSON.parse(vocab.toString()), JSON.parse(config.toString()))
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = { mjs: pathToFileURL(join(dir, 'ort-wasm-simd-threaded.mjs')).href }
  ort.env.wasm.wasmBinary = wasm
  const session = await ort.InferenceSession.create(weights, { executionProviders: ['wasm'] })
  return { session, tokenizer }
}

// Sort by token length to reduce padding. Mean-pool only non-padding tokens and
// normalize sentence vectors for cosine comparison. No evidence leaves the process.
export async function embed(strings: string[]): Promise<number[][]> {
  if (!strings.length) return []
  cache ??= start().catch((err) => {
    cache = undefined
    throw new Error('Local AI could not start. Run npm run weights and restart the server.', { cause: err })
  })
  const { tokenizer, session } = await cache
  const results = new Array<number[]>(strings.length)
  const rows = strings
    .map((text, pos) => {
      let { ids } = tokenizer.encode(text)
      if (ids.length > 256) ids = [...ids.slice(0, 255), 102]
      return { ids, pos }
    })
    .sort((a, b) => a.ids.length - b.ids.length)
  for (let i = 0; i < rows.length; i += 8) {
    if (i) await yieldToServer()
    const batch = rows.slice(i, i + 8)
    const width = batch.at(-1)!.ids.length
    const dims = [batch.length, width]
    const size = width * batch.length
    const tokens = new BigInt64Array(size)
    const attention = new BigInt64Array(size)
    batch.forEach(({ ids }, row) => {
      tokens.set(ids.map(BigInt), row * width)
      attention.fill(1n, row * width, row * width + ids.length)
    })
    const tensor = (data: BigInt64Array) => new ort.Tensor('int64', data, dims)
    const inputs = {
      input_ids: tensor(tokens),
      attention_mask: tensor(attention),
      token_type_ids: tensor(new BigInt64Array(size)),
    }
    const { last_hidden_state: output } = await session.run(inputs)
    try {
      const features = output.dims[2]
      if (output.type !== 'float32' || features !== 384) throw new Error('Unexpected embedding shape')
      const data = output.data as Float32Array
      batch.forEach(({ ids, pos }, row) => {
        const vec = Array(features).fill(0)
        for (let k = 0; k < ids.length; k++) {
          const base = (row * width + k) * features
          for (let j = 0; j < features; j++) vec[j] += data[base + j]
        }
        const magnitude = Math.hypot(...vec)
        if (!Number.isFinite(magnitude) || magnitude <= 0) throw new Error('Invalid sentence embedding')
        results[pos] = vec.map((v) => v / magnitude)
      })
    } finally {
      output.dispose()
      for (const input of Object.values(inputs)) input.dispose()
    }
  }
  return results
}
