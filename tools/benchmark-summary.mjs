import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => JSON.parse(readFileSync(path, 'utf8'))
const data = read(process.argv[2])
console.log('## Benchmark · median ns/op')
console.log('Lower is better. Shared runner timings are informational.\n')
console.log(data.cpu, '·', data.blood, '· Node', data.node, '· npm to-regex-range@5.0.1')
console.log('·', data.rust.compiler ?? data.rust, '·', data.crate ?? [data.rust.plain, data.rust.memo].join(', '))

function row(label, ...values) {
  const cells = values.map(value => {
    if (value === null) return '—'
    assert.ok(Number.isFinite(value) && value > 0, 'Invalid timing for ' + label)
    return value.toFixed(2)
  })
  console.log('|', label, '|', cells.join(' | '), '|')
}

function median(samples) {
  const times = samples.map(x => x).sort((a,b) => a-b)
  assert.ok(times.length && times.length % 2 === 1)
  return times[times.length >> 1]
}

console.log('\n| Case | Blood | Blood cached | npm | Rust plain | Rust memo |')
console.log('|---|---:|---:|---:|---:|---:|')
for (const item of [{name: 'first', ...data.first}, ...data.cases]) {
  row(item.name, ...['blood','cache','npm','rust','memo'].map(key => median(item[key])))
}
