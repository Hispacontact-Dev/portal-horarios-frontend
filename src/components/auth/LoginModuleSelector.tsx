import {
  LOGIN_MODULE_COPY,
  LOGIN_MODULE_ORDER,
  type LoginModule,
} from "@/lib/utils/login-module";
import { cn } from "@/lib/utils/cn";

interface LoginModuleSelectorProps {
  selected: LoginModule;
  disabled: boolean;
  onSelect: (module: LoginModule) => void;
}

const SELECTED_CLASSES: Record<LoginModule, string> = {
  gestion_humana: "bg-[var(--accent)] text-[var(--bg)]",
  operacion: "bg-[var(--accent-900)] text-[var(--bg)]",
};

export function LoginModuleSelector({ selected, disabled, onSelect }: LoginModuleSelectorProps) {
  return (
    <div role="group" aria-label="Módulo" className="flex border border-[var(--neutral-700)]">
      {LOGIN_MODULE_ORDER.map((module) => {
        const isSelected = module === selected;
        return (
          <button
            key={module}
            type="button"
            aria-pressed={isSelected}
            disabled={disabled}
            onClick={() => onSelect(module)}
            className={cn(
              "font-heading h-[50px] flex-1 px-2 text-[19px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-default",
              isSelected ? SELECTED_CLASSES[module] : "hover:bg-[var(--accent-ghost)]"
            )}
          >
            {LOGIN_MODULE_COPY[module].label}
          </button>
        );
      })}
    </div>
  );
}
