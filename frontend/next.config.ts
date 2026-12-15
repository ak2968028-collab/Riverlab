import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Use standalone output for Docker; Vercel manages its own serverless/edge output.
  output: process.env.VERCEL ? undefined : "standalone",
};

export default nextConfig;
