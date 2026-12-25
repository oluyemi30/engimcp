import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // The desktop app runs Studio from a folder without npm.
  ...(process.env.STUDIO_STANDALONE ? { output: "standalone" as const, outputFileTracingRoot: import.meta.dirname } : {}),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default config;
