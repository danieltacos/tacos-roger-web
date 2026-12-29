import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Genera un sitio 100% estático en la carpeta "out" (se sube a Netlify tal cual)
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  // Solo para "npm run demo": permite abrirla desde el celular en la red local
  allowedDevOrigins: process.env.DEMO_IPS?.split(",").filter(Boolean),
  // En el demo se oculta el botón de Next, que tapa los de la app en el celular
  devIndicators: process.env.NEXT_PUBLIC_MODO_DEMO ? false : undefined,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
