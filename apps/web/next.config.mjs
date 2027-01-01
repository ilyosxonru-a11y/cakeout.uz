/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: `npm run build` writes plain files to ./out, servable by Caddy or any static host.
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  // Set by the GitHub Pages workflow ("/cakeout.uz" until the custom domain is live, then "").
  basePath: process.env.BASE_PATH || "",
  env: { NEXT_PUBLIC_BASE_PATH: process.env.BASE_PATH || "" },
};

export default nextConfig;
