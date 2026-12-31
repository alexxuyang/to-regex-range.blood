# to-regex-range.blood

[![CI](https://github.com/alexxuyang/to-regex-range.blood/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/alexxuyang/to-regex-range.blood/actions/workflows/ci.yml)

[English](README.md) · 简体中文 · [v0.1.0](https://github.com/alexxuyang/to-regex-range.blood/releases/tag/v0.1.0) · [MIT](LICENSE)

用纯 Blood 将十进制整数闭区间转换为正则表达式片段，可用于匹配带编号的文件、校验端口号或拼接更大的模式。生成器按十进制边界拆分区间，无需逐个枚举整数。没有运行时依赖，也无需申请系统能力。

跨平台 CI 和每周性能测试使用 Blood 0.0.28。手动运行 Benchmark 时，勾选 `compare_025` 可在同一台 Linux x64 机器上对照 0.0.25。

## 快速开始

在 Blood 项目根目录执行以下命令。包名和命名空间均为 `regex_range`。

```sh
blood pkg add github:alexxuyang/to-regex-range.blood@v0.1.0 --name regex_range
```

将示例保存到源码目录，把命名空间改为你的项目名称，然后运行 `blood test`。

```blood
namespace app

test "numbers and file IDs" {
    assert regex_range.generate(1, 100) == "(?:[1-9]|[1-9][0-9]|100)"
    let opts = regex_range.Options { strict_zeros: true }
    assert regex_range.from_strings("001", "012", opts)? == "(?:00[1-9]|01[0-2])"
}
```

第二个模式在整串匹配时接受 `001` 至 `012`，拒绝 `1`、`013` 和 `0001`。返回的片段**不带首尾锚点**。校验完整字符串时可使用官方 regex 包的 `Matcher.matches`，参见[引擎集成测试](tools/engine_tests.blood.in)。

## 接口与选项

- `generate(a, b)` 接受任意顺序的两个有符号 64 位整数，包含两端。
- `generate_with(a, b, opts)` 使用下表中的选项。
- `from_strings(a, b, opts)` 接受 ASCII 数字，开头可带负号。格式错误返回 `std.Malformed`，超出 i64 范围返回 `std.Overflow`。负零按零处理。

| 选项 | 默认值 | 作用 |
|---|---|---|
| `wrap` | `true` | 用 `(?:…)` 包裹多分支表达式。关闭后拼接其他模式时需自行分组。 |
| `capture` | `false` | 使用捕获组，优先于 `wrap`。未补零且相等的端点始终返回字面量。 |
| `shorthand` | `false` | 用 `\d` 表示任意数字。部分引擎也会匹配非 ASCII 数字。 |
| `strict_zeros` | `false` | 对带前导零的字符串区间要求固定宽度。 |

只要一个端点带前导零，就按较宽端点的数字位数补零，负号不计入宽度。默认允许省略部分或全部补位零。倒序、负数、相等和相邻端点统一使用这套规则，与 npm 5.0.1 的部分行为不同。补零过多可能超出引擎的重复次数限制。

## 重复使用区间

```blood
namespace app

test "caller-owned cache" {
    let cache = regex_range.Cache.new()
    assert cache.generate(1, 9) == "[1-9]"
    assert cache.generate(1, 9) == "[1-9]"
    assert cache.len() == 1
    cache.clear()
}
```

多次调用时复用同一个缓存。它优先检查最近命中的条目，最多保留 16 项，满后淘汰最早插入的一项。端点顺序和选项都计入缓存键。自定义选项可用 `cache.generate_with(a, b, opts)`，返回的字符串可独立修改。区间各不相同时直接调用 `generate` 更快。字符串接口不使用缓存。

## 与 npm、Rust 的性能对比

在 Apple M1 Max（macOS arm64）上，Blood 的可选缓存接口在 15 项中均快于 npm。两个 Rust 库首次调用更快。重复生成同一个端口区间时，使用缓存让 Blood 的中位耗时从 **202.80 ns 降至 15.79 ns**。

下表单位为 **ns/次**，越低越好，加粗表示该行最快。仅测生成或取回正则片段的耗时，排除进程启动、模块加载、正则编译和匹配。

- Blood 0.0.25 Release 分别调用 `generate` 和 `Cache.generate`。
- Node.js 24.19.0 运行 [to-regex-range 5.0.1](https://www.npmjs.com/package/to-regex-range/v/5.0.1)，保留默认缓存。
- Rust 1.82.0 使用 `-O`。整数列为无缓存的 [to-regex-range 0.1.1](https://crates.io/crates/to-regex-range/0.1.1)，字符串列为自带全局缓存的 [regex-range 0.2.0](https://crates.io/crates/regex-range/0.2.0)，输入字符串提前准备。

### 首次调用和动态区间

| 场景 | Blood 直接 | Blood 缓存 | npm | Rust 整数 | Rust 字符串 |
|---|---:|---:|---:|---:|---:|
| 首次调用 | 44416.50 | 45959.00 | 416354.00 | **17666.00** | 23563.00 |
| 端口 | **201.38** | 234.78 | 2958.90 | 3290.20 | 3408.37 |
| 负数 | **124.15** | 167.16 | 1746.13 | 1802.94 | 1939.45 |
| 跨零 | **265.06** | 295.45 | 4228.88 | 4121.26 | 4552.33 |
| 百万级 | **173.58** | 211.96 | 2728.03 | 3189.25 | 3462.28 |
| 大区间 | **712.57** | 756.84 | 11052.98 | 9677.57 | 9451.62 |

### 重复区间

| 场景 | Blood 直接 | Blood 缓存 | npm | Rust 整数 | Rust 字符串 |
|---|---:|---:|---:|---:|---:|
| 8 个区间轮换 | 202.54 | **18.89** | 198.57 | 3385.56 | 179.65 |
| 端点相同 | 11.52 | **3.75** | 8.41 | 24.01 | 25.69 |
| 端点相邻 | 33.24 | **3.74** | 174.11 | 68.36 | 170.79 |
| 个位数 | 40.22 | **3.61** | 163.50 | 454.41 | 173.23 |
| 负数 | 123.16 | **18.37** | 183.15 | 1781.17 | 191.00 |
| 端口 | 202.80 | **15.79** | 176.59 | 3428.95 | 176.83 |
| 跨零 | 178.24 | **14.38** | 177.71 | 3381.06 | 184.65 |
| 百万级 | 108.26 | **14.38** | 173.49 | 2520.51 | 181.96 |
| 大区间 | 716.52 | **21.57** | 198.47 | 9260.88 | 267.75 |

首次调用测量每种实现分别在 42 个新进程中生成 1–65535 的耗时。其余各项每个进程预热 30 批，两轮合计取 90 个批次单次平均耗时的中位数。动态区间每批从空缓存开始，处理 512 个不同区间。重复区间预热 1 个或 8 个键后，每批调用 4,096 次。脚本逐项核对生成结果与 npm 的文本是否一致。数据仅代表本机和这些输入。

[测试方法和复测命令](benchmarks/README.md) · [第一轮数据](benchmarks/optimized-1.json) · [第二轮数据](benchmarks/optimized-2.json)

## 测试

在库根目录执行以下命令。可选的引擎集成测试需要 Blood 官方源码。npm 对照测试覆盖三组选项共 1,875 组无补零整数输入。

```sh
blood check
blood lint
blood test
blood test --release
sh tools/engine.sh /path/to/blood/pkg/regex
tmp=$(mktemp -d)
npm install --prefix "$tmp" --ignore-scripts --no-audit --no-fund to-regex-range@5.0.1
node tools/compare.mjs "$tmp/node_modules/to-regex-range"
```

## 许可证

采用 [MIT 许可证](LICENSE)。算法改编自 [micromatch/to-regex-range](https://github.com/micromatch/to-regex-range)，保留[上游 MIT 声明](tools/LICENSE.to-regex-range)。
