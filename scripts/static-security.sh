#!/bin/sh
set -eu

case "$(docker info --format '{{.Architecture}}')" in
  x86_64|amd64) digest=fd7955367751400a1c38cda93a251b855bdf76fd11f6e14c3463b3b76f5ba2cc ;;
  aarch64|arm64) digest=182ff7056924d27ed121a1fc35ca354bebdac591a8b7cd6db67272b9cbbaa176 ;;
  *) echo 'No verified Semgrep image is pinned for this platform.' >&2; exit 1 ;;
esac

image="semgrep/semgrep@sha256:$digest" # Community Edition 1.188.0
if ! docker image inspect "$image" >/dev/null 2>&1; then
  docker pull "$image"
fi

docker run --rm --pull never --network none --cap-drop ALL --security-opt no-new-privileges:true \
  --mount "type=bind,source=$(pwd),target=/src,readonly" --workdir /src \
  --entrypoint semgrep "$image" scan --config scripts/security-rules.yml \
    --config security/semgrep/gitlab-nodejs --config security/semgrep/gitlab-mit --metrics off \
    --disable-version-check --no-git-ignore --strict --error \
    --exclude 'security/semgrep/**' --exclude 'node_modules/**' --exclude 'dist/**' .
