import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["mqtt"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
