import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{source: "/clang-0.3.0/:path*", headers: [{key: "Cache-Control", value: "public, max-age=31536000, immutable"}]}];
  },
  serverExternalPackages: ["mqtt"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
