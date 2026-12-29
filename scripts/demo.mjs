// npm run demo → abre la app con datos inventados para probarla en la compu o en
// un celular de la misma red Wi-Fi. No se conecta a Supabase (ver src/lib/demo.ts).
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";

const puerto = process.env.PORT ?? "3100";
const ips = Object.values(networkInterfaces())
  .flat()
  .filter((r) => r.family === "IPv4" && !r.internal)
  .map((r) => r.address);

console.log("\n🌮 MODO DEMO · datos inventados, no registra ventas reales");
console.log(`   En esta compu:   http://localhost:${puerto}`);
for (const ip of ips) console.log(`   En tu celular:   http://${ip}:${puerto}`);
console.log("   Entra con cualquier correo y contraseña (cajero@demo.mx entra como cajero)\n");

const servidor = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "dev", "--hostname", "0.0.0.0", "--port", puerto],
  { stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_MODO_DEMO: "1", DEMO_IPS: ips.join(",") } },
);
servidor.on("exit", (codigo) => process.exit(codigo ?? 0));
