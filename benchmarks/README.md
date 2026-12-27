# 整数区间生成基准

Apple M1 Max · macOS arm64 · Blood 0.0.25 Release · Node.js 24.19.0 · rustc 1.82.0 -O

单位为 ns/次，越低越好。Blood Cache 在这 15 项中均快于 npm。两款 Rust 库首次调用更快。若连续生成不同区间，直接调用 Blood 的 generate 可以省去缓存查找与写入。

| 场景 | 原 Blood | Blood 直接 | Blood Cache | npm | Rust 整数 | Rust 字符串 | npm / Cache |
|---|---:|---:|---:|---:|---:|---:|---:|
| first | 55500.00 | 44416.50 | 45959.00 | 416354.00 | 17666.00 | 23563.00 | 9.06× |
| ports | 877.12 | 201.38 | 234.78 | 2958.90 | 3290.20 | 3408.37 | 12.60× |
| negative | 475.99 | 124.15 | 167.16 | 1746.13 | 1802.94 | 1939.45 | 10.45× |
| signed | 1050.38 | 265.06 | 295.45 | 4228.88 | 4121.26 | 4552.33 | 14.31× |
| million | 769.21 | 173.58 | 211.96 | 2728.03 | 3189.25 | 3462.28 | 12.87× |
| large | 3054.53 | 712.57 | 756.84 | 11052.98 | 9677.57 | 9451.62 | 14.60× |
| rotate | — | 202.54 | 18.89 | 198.57 | 3385.56 | 179.65 | 10.51× |
| single | 10.56 | 11.52 | 3.75 | 8.41 | 24.01 | 25.69 | 2.24× |
| adjacent | 35.01 | 33.24 | 3.74 | 174.11 | 68.36 | 170.79 | 46.57× |
| digit | 94.31 | 40.22 | 3.61 | 163.50 | 454.41 | 173.23 | 45.28× |
| negative-repeat | 455.70 | 123.16 | 18.37 | 183.15 | 1781.17 | 191.00 | 9.97× |
| ports-repeat | 914.27 | 202.80 | 15.79 | 176.59 | 3428.95 | 176.83 | 11.19× |
| signed-repeat | 902.92 | 178.24 | 14.38 | 177.71 | 3381.06 | 184.65 | 12.36× |
| million-repeat | 533.47 | 108.26 | 14.38 | 173.49 | 2520.51 | 181.96 | 12.06× |
| large-repeat | 3000.00 | 716.52 | 21.57 | 198.47 | 9260.88 | 267.75 | 9.20× |

## 测试口径

- Blood 两列分别调用 `generate` 和 `Cache.generate`。后者是调用方持有的 16 项 FIFO 缓存，返回独立字符串，优先检查最近命中项。首次调用从空缓存开始。原 Blood 列取自[此前单轮基线](baseline.md)，当时没有轮换场景，循环也没有新增的键索引取模操作。
- npm 使用 [to-regex-range 5.0.1](https://www.npmjs.com/package/to-regex-range/v/5.0.1) 的默认全局缓存。同值和相邻端点会提前返回。Rust 整数列为 [to-regex-range 0.1.1](https://crates.io/crates/to-regex-range/0.1.1)，不带缓存。Rust 字符串列为 [regex-range 0.2.0](https://crates.io/crates/regex-range/0.2.0)，使用内置全局缓存，输入字符串在计时前准备好。五列均以默认选项返回正则源码，不含正则编译和匹配。
- first 在每个新进程首次生成 1..65535，合并两轮共 42 次取中位数。不含进程启动和模块加载。其余每轮每端 3 个进程，每进程每场景预热 30 批、计时 15 批，合并 90 个批次的单次平均值取中位数。进程顺序按轮换位。
- 前五项动态区间每批运行 512 个不同的键。起点依次为 1..65535、-9999..-1000、-10000..10000、0..1000000、123456789..987654321012。左端固定，右端每次加一，负数场景减一。每批从空缓存开始，计入写入开销。
- rotate 为 1..65535 至 1..65542 循环。single、adjacent、digit 分别固定为 42..42、9..10、1..9。其余 repeat 场景重复对应动态区间的第一个键。重复和轮换每批 4096 次，预先访问所有键。
- 每批核对结果总长度，计时外逐个核对 Blood 和 Rust 返回值与 npm 的完整文本。第二轮额外在完整文本校验前预热 Blood 重复键，清空 Rust 动态键缓存。两轮计时逻辑相同。结果仅代表这台机器、这些库和这些整数输入。
- [第一轮数据](optimized-1.json) · [第二轮数据](optimized-2.json) · [Blood 驱动](../tools/bench.blood.in) · [Rust 驱动](../tools/bench.rs.in)

## 复测

从库根目录运行。两款 Rust 发布包均无运行时依赖。省略最后一个参数可以仅比较 Blood 与 npm。

```sh
set -eu
tmp=$(mktemp -d)
npm install --prefix "$tmp" --ignore-scripts --no-audit --no-fund to-regex-range@5.0.1
for spec in to-regex-range/0.1.1 regex-range/0.2.0; do
  curl -fsSL "https://crates.io/api/v1/crates/$spec/download" -o "$tmp/lib.crate"
  tar -xzf "$tmp/lib.crate" -C "$tmp"
done
for round in 1 2; do
  node tools/bench.mjs "$tmp/node_modules/to-regex-range" "$tmp" > "$tmp/round-$round.json"
done
```
