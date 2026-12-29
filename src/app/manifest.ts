import type { MetadataRoute } from "next";

// Necesario con output: "export" para que se genere como archivo
export const dynamic = "force-static";

/** Permite instalar la app en la pantalla de inicio del celular. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Tacos el Roger",
    short_name: "El Roger",
    description: "Ventas, inventario y reportes de la taquería",
    lang: "es-MX",
    start_url: "/inicio/",
    scope: "/",
    display: "standalone",
    background_color: "#f7ebd9",
    theme_color: "#c62828",
    icons: [
      { src: "/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // "maskable": Android lo recorta en círculo; el logo completo cabe en la zona segura
      { src: "/icono-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
