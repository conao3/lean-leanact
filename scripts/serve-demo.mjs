import fs from "node:fs"
import http from "node:http"
import path from "node:path"

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
}

function parseArgs(argv) {
  let root = path.resolve("examples/todo/web/dist")
  let port = 4173
  let help = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--help" || arg === "-h") {
      help = true
    } else if (arg === "--root" && argv[i + 1]) {
      root = path.resolve(argv[++i])
    } else if (arg === "--port" && argv[i + 1]) {
      port = Number(argv[++i])
    } else if (/^\d+$/.test(arg)) {
      port = Number(arg)
    }
  }
  return { root, port, help }
}

const { root, port, help } = parseArgs(process.argv.slice(2))

if (help) {
  console.log("Usage: leanact-demo [--port <0-65535>] [--root <dir>]")
  console.log("Serves the prebuilt leanact Todo demo on http://127.0.0.1:<port>")
  process.exit(0)
}

if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`Invalid port: ${port}`)
  process.exit(252)
}

if (!fs.existsSync(path.join(root, "index.html"))) {
  console.error(`Missing built demo at ${root}. Run 'make build-web' first.`)
  process.exit(254)
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url ?? "/").split("?")[0] ?? "/"
  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "")
  const candidate = path.resolve(root, rel)
  const target =
    candidate.startsWith(root + path.sep) &&
    fs.existsSync(candidate) &&
    fs.statSync(candidate).isFile()
      ? candidate
      : path.join(root, "index.html")
  const ext = path.extname(target)
  res.writeHead(200, { "content-type": MIME[ext] ?? "application/octet-stream" })
  fs.createReadStream(target).pipe(res)
})

server.listen(port, "127.0.0.1", () => {
  const addr = server.address()
  const actualPort = typeof addr === "object" && addr ? addr.port : port
  console.log(`http://127.0.0.1:${actualPort}`)
})
