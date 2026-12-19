import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import assert from 'node:assert/strict'
const manifest = JSON.parse(await readFile('lib/ai/model-manifest.json', 'utf8'))
for (const route of ['studio', 'inngest', 'maintenance']) {
  const path = resolve('.next/server/app/api', route, 'route.js.nft.json')
  const { files } = JSON.parse(await readFile(path, 'utf8'))
  const traced = new Set(files.map((p) => resolve(dirname(path), p)))
  for (const name of Object.keys(manifest))
    assert(traced.has(resolve('model-assets', name)), 'Missing model file ' + name + ' in ' + route)
  for (const file of traced)
    assert(
      !/\/(?:\.data(?:\/|$)|\.env(?:\.|$)|storage\.key$)/.test(file),
      'Private file included by ' + route,
    )
  console.log('Verified ' + route + ' route with all ' + Object.keys(manifest).length + ' model assets.')
}
