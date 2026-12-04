import type { NextConfig } from "next";

// Static export so the UI can be hosted anywhere (GitHub Pages included).
// NEXT_PUBLIC_BASE_PATH sets a sub-path such as /daentra-digital-twin/app.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  basePath: basePath || undefined,
  images: { unoptimized: true },
  trailingSlash: true,
};

export default nextConfig;
