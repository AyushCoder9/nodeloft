import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["sharp", "ffmpeg-static", "@electric-sql/pglite"],
  outputFileTracingIncludes: {
    "/.well-known/workflow/**": ["./node_modules/ffmpeg-static/ffmpeg", "./node_modules/geist/dist/fonts/geist-sans/Geist-Bold.ttf"],
  },
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "x-content-type-options", value: "nosniff" }, { key: "referrer-policy", value: "strict-origin-when-cross-origin" }, { key: "x-frame-options", value: "SAMEORIGIN" },
      { key: "permissions-policy", value: "camera=(), geolocation=(), payment=()" }, { key: "strict-transport-security", value: "max-age=63072000; includeSubDomains; preload" },
    ] }, { source: "/video/:file*", headers: [{ key: "cache-control", value: "public, max-age=86400, stale-while-revalidate=604800" }] }];
  },
};
export default withWorkflow(nextConfig);
