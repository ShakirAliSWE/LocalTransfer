import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@localtransfer/core"],
  // Capacitor / static hosting later
  // output: "export",
};

export default nextConfig;
