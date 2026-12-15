#!/usr/bin/env bash
# Packs @buttery-ui/motion as npm would publish it, installs the tarball in a fresh project with npm,
# then typechecks and runs smoke/consumer.ts there. Fails on a missing file, export or type.
set -euo pipefail

package_dir="$(cd "$(dirname "$0")/.." && pwd)"
tsc="$package_dir/node_modules/.bin/tsc"
project="$(mktemp -d)"
trap 'rm -rf "$project"' EXIT

cd "$package_dir"
pnpm build >/dev/null
tarball="$(pnpm pack --pack-destination "$project" | tail -n 1)"

cd "$project"
cat > package.json <<'JSON'
{ "name": "fresh-project", "private": true, "type": "module" }
JSON
cat > tsconfig.json <<'JSON'
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022"],
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "types": [],
    "strict": true,
    "outDir": "out"
  },
  "files": ["consumer.ts"]
}
JSON
cp "$package_dir/smoke/consumer.ts" .
npm install --no-audit --no-fund --silent "$tarball"
"$tsc" -p tsconfig.json
node out/consumer.js
