import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["couchbase", "agora-agent-server-sdk"],
};

export default nextConfig;
