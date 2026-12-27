// node tools/bench.mjs /path/to/node_modules/to-regex-range
import {cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir, cpus, release} from 'node:os'
import {join, resolve} from 'node:path'
import {execFileSync,spawnSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const pkg = resolve(process.argv[2])
const version = require(join(pkg,'package.json')).version
assert.equal(version,'5.0.1')
const gen = require(pkg)
const cases = [
  ['ports',1,65535,1], ['negative',-9999,-1000,-1],
  ['signed',-10000,10000,1], ['million',0,1000000,1],
  ['large',123456789,987654321012,1],
  ['rotate',1,65535,1], ['single',42,42,0], ['adjacent',9,10,0], ['digit',1,9,0],
  ['negative-repeat',-9999,-1000,0], ['ports-repeat',1,65535,0], ['signed-repeat',-10000,10000,0],
  ['million-repeat',0,1000000,0], ['large-repeat',123456789,987654321012,0]
].map(([name,a,b,d])=>({name,a,b,d,n:name==="rotate"?4096:d?512:4096,keys:name==="rotate"?8:d?512:1}))

if (process.argv[3] === 'child') {
  const t=process.hrtime.bigint()
  const first=gen(1,65535)
  const ns=Number(process.hrtime.bigint()-t)
  console.error('first',ns,first)
  if (process.env.FULL) {
    function batch(a,b,d,n,keys) {
      let sum=0
      const start=process.hrtime.bigint()
      for(let i=0;i<n;i++) sum+=gen(a,b+d*(i%keys)).length
      return [Number(process.hrtime.bigint()-start),sum]
    }
    for(const [id,{a,b,d,n,keys}] of cases.entries()) {
      for(let j=0;j<45;j++) {
        gen.clearCache()
        if(keys<n) for(let i=0;i<keys;i++) gen(a,b+d*i)
        const [elapsed,sum]=batch(a,b,d,n,keys)
        if(j>=30) console.error('sample',id,elapsed,sum)
      }
    }
  }
} else {
  const base=mkdtempSync(join(tmpdir(),'range-bench-'))
  const cwd=join(base,'workspace')
  const rustRoot = process.argv[3] && resolve(process.argv[3])
  const sides=['blood','cache','npm',...(rustRoot?['rust','memo']:[])]
  console.error('ns/op', ...sides)
  const samples=()=>Object.fromEntries(sides.map(k=>[k,[]]))
  const raw={cpu:cpus()[0].model,kernel:release(),node:process.version,npm:version,
    blood:execFileSync('blood',['--version'],{encoding:'utf8'}).trim(),first:samples(),
    rust:rustRoot?{compiler:execFileSync('rustc',['--version'],{encoding:'utf8'}).trim(),plain:'to-regex-range 0.1.1',memo:'regex-range 0.2.0'}:null,
    cases:cases.map(c=>({...c,...samples()}))}
  try {
    mkdirSync(join(cwd,'probe'), {recursive:true})
    mkdirSync(join(cwd,'lib'))
    for(const p of ['src','package.blood']) cpSync(new URL('../'+p, import.meta.url),join(cwd,'lib',p),{recursive:true})
    writeFileSync(join(cwd,'workspace.blood'),'Workspace { members: ["probe","lib"] }')
    writeFileSync(join(cwd,'probe/package.blood'),'Package { name: "probe", src: ".", deps: [Dep { name: "regex_range" }] }')
    const source=readFileSync(new URL('./bench.blood.in',import.meta.url),'utf8')
    const calls=cases.map(({a,b,d,n,keys},i)=>'run('+[i,a,b,d,n,keys].join(', ')+')')
    for(const side of ['blood','cache']) {
      const body=side==='cache'?source.replaceAll('regex_range.generate','cache.generate')
        .replaceAll('// WARM','if keys < n { for i in 0..keys { let _ = cache.generate(a, b + delta * i.to_i64()) } }')
        :source.replaceAll('let cache = regex_range.Cache.new()', '')
      writeFileSync(join(cwd,'probe/main.blood'),body.replace('// CASES',calls.join('\n        ')))
      execFileSync('blood',['build','probe.main','--release','-o',join(base,side)],{cwd,env:{...process.env,BLOOD_DB:join(base,'db')}})
    }
    if(rustRoot) {
      const rust=readFileSync(new URL('./bench.rs.in',import.meta.url),'utf8')
      writeFileSync(join(base,'bench.rs'),rust.replace('// CASES',calls.join(';\n        ')+';'))
      for(const [side,dir] of [['rust','to-regex-range-0.1.1'],['memo','regex-range-0.2.0']]) {
        const name=dir.split('-0.')[0].replaceAll('-','_')
        const lib=join(base,'lib'+name+'.rlib')
        execFileSync('rustc',['--edition','2021','--crate-name',name,'--crate-type','rlib','-O',join(rustRoot,dir,'src/lib.rs'),'-o',lib])
        execFileSync('rustc',['--edition','2021','-O','--extern',name+'='+lib,...(side==='memo'?['--cfg','memo']:[]),join(base,'bench.rs'),'-o',join(base,side)])
      }
    }
    const expected=cases.map(({a,b,d,n,keys})=>Array.from({length:keys},(_,i)=>gen(a,b+d*(i%keys))))
    for(let round=0;round<21;round++) {
      const full=round<3
      for(const side of sides.slice(round%sides.length).concat(sides.slice(0,round%sides.length))) {
        const cmd=side!=='npm'?[join(base,side)]:[process.execPath,fileURLToPath(import.meta.url),pkg,'child']
        const run=spawnSync(cmd[0],cmd.slice(1),{encoding:'utf8',maxBuffer:8*1024*1024,env:full?{FULL:'1'}:{}})
        assert.equal(run.status,0,run.stderr.slice(-500))
        const seen=cases.map(()=>0)
        for(const line of run.stderr.trim().split('\n')) {
          const [kind,id,x,y]=line.split(' ')
          if(kind==='first') {
            assert.equal(x,gen(1,65535))
            raw.first[side].push(+id)
          } else if(kind==='pattern') {
            assert.equal(x,expected[id][seen[id]++])
          } else {
            assert.equal(kind,'sample')
            const c=raw.cases[id]
            assert.equal(+y,expected[id].reduce((s,p)=>s+p.length,0)*(c.n/c.keys))
            c[side].push(+x/c.n)
          }
        }
        if(full && side!=='npm') assert.deepEqual(seen,expected.map(row=>row.length))
      }
    }
    for(const side of sides) {
      assert.equal(raw.first[side].length,21)
      for(const c of raw.cases) assert.equal(c[side].length,45)
    }
    const median=xs=>[...xs].sort((a,b)=>a-b)[xs.length>>1]
    for(const c of [{name:'first',...raw.first},...raw.cases]) {
      console.error(c.name,...sides.map(k=>median(c[k]).toFixed(2)))
    }
    console.log(JSON.stringify(raw,null,2))
  } finally { rmSync(base,{recursive:true,force:true}) }
}
