#!/bin/sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
base=$(mktemp -d)
temp="$base/demo"
mkdir "$temp"
trap 'rm -rf "$base"' EXIT
mkdir "$temp/lib" "$temp/consumer"
cp -R "$root/src" "$root/package.blood" "$temp/lib/"
cp -R "${1:?pass the path to Blood pkg/regex}" "$temp/regex"
cp "$root/tools/engine_tests.blood.in" "$temp/consumer/engine_tests.blood"
echo 'Workspace { members: ["lib", "consumer", "regex"] }' > "$temp/workspace.blood"
echo 'Package { name: "consumer", src: ".", deps: [Dep { name: "regex_range" }, Dep { name: "regex" }] }' > "$temp/consumer/package.blood"
cd "$temp/consumer"
BLOOD_DB="$base/store" blood test --release
