const dev = process.env.NODE_ENV === "development";
export default {
  devIndicators: false,
  experimental: { proxyClientMaxBodySize: "65mb" },
  ...(dev
    ? {
        async rewrites() {
          return {
            beforeFiles: [
              {
                source: "/api/:path*",
                destination: "http://127.0.0.1:8001/:path*",
              },
            ],
            fallback: [{ source: "/:path*", destination: "/" }],
          };
        },
      }
    : { output: "export" }),
};
