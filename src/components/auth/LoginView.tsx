"use client";

import { useState } from "react";
import { LoginForm } from "@/components/auth/LoginForm";
import { LoginModuleSelector } from "@/components/auth/LoginModuleSelector";
import { LoginScene } from "@/components/auth/LoginScene";
import { SessionExpiredNotice } from "@/components/auth/SessionExpiredNotice";
import { Brand } from "@/components/layout/Brand";
import {
  LOGIN_MODULE_COPY,
  isOperacionAccessEnabled,
  type LoginModule,
} from "@/lib/utils/login-module";

export function LoginView({ initialModule }: { initialModule: LoginModule }) {
  const [module, setModule] = useState<LoginModule>(initialModule);
  // Desde que se envía el formulario el acceso queda fijo: cambiarlo a mitad de camino cambiaría
  // el destino de un inicio de sesión que ya está en curso.
  const [isEntering, setIsEntering] = useState(false);

  return (
    <main className="grid min-h-screen grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr_auto] bg-[var(--bg)] text-[var(--text)] lg:grid-cols-[minmax(400px,36%)_minmax(0,1fr)] lg:grid-rows-[auto_1fr_auto]">
      {/* Los 8 px de menos son el padding propio de `Brand`: así logo y formulario se alinean. */}
      <header className="px-3 pb-5 pt-6 lg:px-[calc(clamp(32px,3.6vw,52px)-8px)] lg:pt-8">
        <Brand width={200} />
      </header>

      <LoginScene module={module} />

      <div className="flex w-full max-w-[540px] flex-col justify-center gap-7 justify-self-center px-5 py-7 lg:max-w-[644px] lg:justify-self-start lg:px-[clamp(32px,3.6vw,52px)]">
        <SessionExpiredNotice />
        {isOperacionAccessEnabled() && (
          <LoginModuleSelector selected={module} disabled={isEntering} onSelect={setModule} />
        )}
        <LoginForm module={module} onEnteringChange={setIsEntering} />
      </div>

      <p className="px-5 pb-6 text-[13px] text-[var(--neutral-700)] lg:px-[clamp(32px,3.6vw,52px)]">
        {LOGIN_MODULE_COPY[module].helpText}
      </p>
    </main>
  );
}
