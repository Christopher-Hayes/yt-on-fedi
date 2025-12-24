import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Disable type checking during build (faster builds, won't fail on type errors)
  typescript: {
    ignoreBuildErrors: true,
  },
  // noindex posts and profile pages
  headers: async () => {
    return [
      {
        source: "/post/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        source: "/profile/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        source: "/hashtag/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
  // allow any image domain
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  webpack(config) {
    config.module.rules.push({
      test: /\.svg$/,
      use: ["@svgr/webpack"],
    });

    // Fix Vidstack bundling issues
    if (config.optimization?.splitChunks) {
      config.optimization.splitChunks.cacheGroups = {
        ...config.optimization.splitChunks.cacheGroups,
        vidstack: {
          test: /[\\/]node_modules[\\/](@vidstack)[\\/]/,
          name: "vidstack",
          chunks: "all",
          priority: 30,
        },
      };
    }

    // Ignore optional native dependency that rdf-canonize tries to load
    // It falls back gracefully to JavaScript implementation if not available
    config.resolve.alias = {
      ...config.resolve.alias,
      "rdf-canonize-native": false,
    };

    return config;
  },
};

export default nextConfig;
