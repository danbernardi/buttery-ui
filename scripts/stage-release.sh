#!/usr/bin/env bash
# Stages @buttery-ui/motion's current version on npm, if that version isn't published yet. A staged
# version stays private until a maintainer approves it on npmjs.com (Staged Packages tab) or with
# `npm stage approve <stage-id>`, with 2FA. In CI, npm authenticates through trusted publishing (OIDC),
# which may only stage. Needs npm 11.15 or later.
set -euo pipefail

cd "$(dirname "$0")/.."
name="$(node -p "require('./packages/motion/package.json').name")"
version="$(node -p "require('./packages/motion/package.json').version")"
tag="$name@$version"

if [ -n "$(npm view "$tag" version 2>/dev/null)" ]; then
  echo "$tag is already on npm: nothing to stage."
  exit 0
fi

pnpm motion:build
npm stage publish ./packages/motion --access public

# The same tag changeset publish would create, once per version.
if ! git rev-parse -q --verify "refs/tags/$tag" >/dev/null && ! git ls-remote --exit-code --tags origin "refs/tags/$tag" >/dev/null; then
  git tag "$tag"
  git push origin "refs/tags/$tag"
fi

echo "Staged $tag. Run the fresh-agent review (docs/qa/fresh-agent-review.md), then approve it at"
echo "https://www.npmjs.com/package/$name (Staged Packages) to release it."
