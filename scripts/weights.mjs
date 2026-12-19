import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'

const revision = '751bff37182d3f1213fa05d7196b954e230abad9'
const artifacts = JSON.parse(
  await readFile(new URL('../lib/ai/model-manifest.json', import.meta.url), 'utf8'),
)
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
await mkdir('model-assets', { recursive: true })
for (const [name, expected] of Object.entries(artifacts)) {
  const path = 'model-assets/' + basename(name)
  const cached = await readFile(path).catch(() => null)
  if (cached && digest(cached) === expected) continue
  if (name.startsWith('ort-wasm-')) {
    const bytes = await readFile('node_modules/onnxruntime-web/dist/' + name)
    if (digest(bytes) !== expected) throw new Error('Unexpected ONNX runtime build')
    await writeFile(path, bytes)
    continue
  }
  console.log('Fetching pinned model asset', name)
  for (let i = 0; i < 3; i++) {
    try {
      const response = await fetch(
        'https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/' +
          revision +
          '/' +
          (name.endsWith('.onnx') ? 'onnx/' : '') +
          name +
          '?download=true',
        { signal: AbortSignal.timeout(120000) },
      )
      if (!response.ok) throw new Error('Model download failed (' + response.status + ')')
      const bytes = Buffer.from(await response.arrayBuffer())
      if (digest(bytes) !== expected) throw new Error('Model integrity check failed')
      const tmp = path + '.' + process.pid + '.tmp'
      await writeFile(tmp, bytes)
      await rename(tmp, path)
      break
    } catch (e) {
      if (i === 2) throw e
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
    }
  }
}
console.log('MiniLM weights and tokenizer verified.')
