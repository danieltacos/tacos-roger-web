import Image from "next/image";

/** Logo del negocio, completo y sobre crema para que se distinga del rojo. El tamaño va en className. */
export function Logo({ className, alt = "" }: { className: string; alt?: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center bg-crema ${className}`}>
      <Image src="/logo.webp" alt={alt} width={512} height={512} priority className="size-full object-contain" />
    </span>
  );
}
