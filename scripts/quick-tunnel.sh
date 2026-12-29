#!/usr/bin/env bash
# Run from any directory. Only expose the compiled app, never the Vite dev server.
set -euo pipefail
cd "$(dirname "$0")/.."
for tool in node npm java mvn cloudflared; do
  command -v "$tool" >/dev/null || { echo "Missing $tool. See CLOUDFLARE_TUNNEL_GUIDE.md" >&2; exit 1; }
done
export PORT="${PORT:-9100}"
node -e '
  const net = require("node:net")
  const port = Number(process.env.PORT)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Choose PORT from 1024 to 65535")
  const check = net.createServer()
  check.on("error", () => { console.error("Choose an unused PORT"); process.exit(1) })
  check.listen(port, "127.0.0.1", () => check.close())
'
(cd frontend && npm ci && VITE_API_URL='' VITE_WS_URL='' npm run build)
mvn -B -ntp -f backend/pom.xml package
log=$(mktemp)
cleanup() {
  if [[ -n "${app_pid:-}" ]]; then kill "$app_pid" 2>/dev/null || true; fi
  if [[ -n "${tunnel_pid:-}" ]]; then kill "$tunnel_pid" 2>/dev/null || true; fi
  rm -f "$log"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
cloudflared tunnel --url "http://127.0.0.1:$PORT" >"$log" 2>&1 &
tunnel_pid=$!
for ((n=0; n<60; n++)); do
  origin=$(grep -Eo 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' "$log" | head -1 || true)
  [[ -n "$origin" ]] && break
  kill -0 "$tunnel_pid" 2>/dev/null || break
  sleep 1
done
if [[ -z "${origin:-}" ]]; then
  echo "No Quick Tunnel address. Check cloudflared and network access." >&2
  tail -n 10 "$log" >&2
  exit 1
fi
echo "Open this temporary HTTPS address on the computer once Spring starts: $origin"
echo "Anyone with the URL can open the app. Press Ctrl+C when finished."
LENSSYNC_FRONTEND_URL="$origin" SPRING_PROFILES_ACTIVE=prod java -Xmx224m \
  -jar backend/target/lenssync-backend.jar --server.address=127.0.0.1 \
  --spring.web.resources.static-locations=file:./frontend/dist/ &
app_pid=$!
while kill -0 "$tunnel_pid" 2>/dev/null && kill -0 "$app_pid" 2>/dev/null; do sleep 2; done
echo "Tunnel or local server stopped." >&2
exit 1
