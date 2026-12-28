import http from "node:http";

// Stamps every request with the address of the socket it came in on, replacing
// any client-sent value, so lib/admin.js and the removal rate limit can tell a
// loopback caller from a remote one. Next itself only fills X-Forwarded-For when
// the client did not send one, which makes that header spoofable. The config
// loads in the server process before it handles any request.
if (!globalThis.__sqrapPeerStamp) {
  globalThis.__sqrapPeerStamp = true;
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (event, req, ...rest) {
    if (event === "request" && req?.headers) req.headers["x-sqrap-peer"] = req.socket?.remoteAddress || "";
    return emit.call(this, event, req, ...rest);
  };
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  // SigLIP image embeddings (lib/siglip.js) load onnxruntime-node's native
  // binding at runtime: keep both out of the bundle.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
  // Vercel runs linux x64: leave out the other platforms' ONNX Runtime builds,
  // the WebAssembly runtime (Node uses the native one) and any model weights a
  // local run cached inside the package (they download to /tmp on Vercel).
  outputFileTracingExcludes: {
    "*": [
      "./node_modules/onnxruntime-node/bin/napi-v3/darwin/**/*",
      "./node_modules/onnxruntime-node/bin/napi-v3/win32/**/*",
      "./node_modules/onnxruntime-node/bin/napi-v3/linux/arm64/**/*",
      "./node_modules/onnxruntime-web/**/*",
      "./node_modules/@huggingface/transformers/.cache/**/*",
    ],
  },
  // The home page film never changes under its name: a new cut gets new file names.
  async headers() {
    return [{ source: "/film/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
  // The cron pipeline launches Chromium: Playwright reads files the tracer
  // misses (browsers.json), and @sparticuz/chromium unpacks its bin/ at runtime.
  // onnxruntime-node's binding (SigLIP, lib/siglip.js) loads libonnxruntime.so
  // beside it through its rpath, which the tracer cannot see: without these the
  // function fails to load ONNX Runtime and no image is embedded.
  outputFileTracingIncludes: {
    "/api/cron/pipeline": ["./node_modules/playwright-core/**/*", "./node_modules/@sparticuz/chromium/bin/**/*"],
    "*": ["./node_modules/onnxruntime-node/bin/napi-v3/linux/x64/*.so*"],
  },
};

export default nextConfig;
