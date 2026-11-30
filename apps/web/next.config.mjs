/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: `npm run build` writes plain files to ./out, servable by Caddy or any static host.
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
