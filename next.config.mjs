// En las vistas previas de Vercel (una por PR) el módulo de operación sale encendido y con datos de
// ejemplo, para poder revisarlo antes de publicarlo. Producción y local no cambian: ahí siguen
// mandando las variables del entorno, y si una está definida en la vista previa también gana.
const isVercelPreview = process.env.VERCEL_ENV === "preview";

/** @type {import('next').NextConfig} */
const nextConfig = isVercelPreview
  ? {
      env: {
        NEXT_PUBLIC_OPS_ENABLED: process.env.NEXT_PUBLIC_OPS_ENABLED || "true",
        NEXT_PUBLIC_OPS_MOCKS: process.env.NEXT_PUBLIC_OPS_MOCKS || "true",
      },
    }
  : {};

export default nextConfig;
