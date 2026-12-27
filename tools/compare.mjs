// Usage: node tools/compare.mjs /path/to/node_modules/to-regex-range
import {cpSync, mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {execFileSync,spawnSync} from 'node:child_process'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const pkg = resolve(process.argv[2])
assert.equal(require(join(pkg, 'package.json')).version, '5.0.1')
const reference = require(pkg)
const base = mkdtempSync(join(tmpdir(), 'range-'))
const cwd = join(base, 'workspace')
try {
  mkdirSync(join(cwd,'probe'), {recursive:true})
  mkdirSync(join(cwd,'lib'))
  for (const p of ['src','package.blood']) {
    cpSync(new URL('../'+p, import.meta.url), join(cwd,'lib',p), {recursive:true})
  }
  writeFileSync(join(cwd,'workspace.blood'),'Workspace { members: ["probe","lib"] }')
  writeFileSync(join(cwd,'probe/package.blood'),'Package { name: "probe", src: ".", deps: [Dep { name: "regex_range" }] }')
  writeFileSync(join(cwd,'probe/main.blood'),`namespace probe
pub fn main() -> u8 {
    provide { std.sys.SystemStdio } {
        let bounds: [i64; 25] = [-1000000, -10001, -999, -123, -100, -99, -11, -10, -9, -2, -1, 0, 1, 2, 8, 9, 10, 11, 19, 99, 100, 101, 345, 99999, 1000000]
        for a in bounds {
            for b in bounds {
                std.sys.Stdio.eprintln(regex_range.generate(a, b))
                std.sys.Stdio.eprintln(regex_range.generate_with(a, b, regex_range.Options { shorthand: true, wrap: false }))
                std.sys.Stdio.eprintln(regex_range.generate_with(a, b, regex_range.Options { capture: true }))
            }
        }
        0u8
    }
}`)
  const exe = join(base,'check')
  execFileSync('blood',['build','probe.main','--release','-o',exe],{cwd,env:{...process.env,BLOOD_DB:join(base,'db')}})
  const run = spawnSync(exe,[],{encoding:'utf8'})
  assert.equal(run.status,0)
  const lines = run.stderr.trim().split('\n')
  const bounds = [-1000000,-10001,-999,-123,-100,-99,-11,-10,-9,-2,-1,0,1,2,8,9,10,11,19,99,100,101,345,99999,1000000]
  let count = 0
  for (const a of bounds) for (const b of bounds) {
    for (const opts of [{},{shorthand:true,wrap:false},{capture:true}]) {
      const source = lines[count++]
      assert.equal(source,reference(a,b,opts),JSON.stringify({a,b,opts,source,expected:reference(a,b,opts)}))
      const re = new RegExp('^(?:'+source+')$')
      for (const n of [...bounds,a-1,a+1,b-1,b+1]) {
        assert.equal(re.test(String(n)), n>=Math.min(a,b) && n<=Math.max(a,b))
      }
    }
  }
  assert.equal(lines.length,count)
  console.log(count+' exact npm comparisons passed')
} finally {
  rmSync(base,{recursive:true,force:true})
}
