// Campo de la librería de componentes: etiqueta arriba (antes flotaba dentro del campo).
import { useId } from "react";
import { cn } from "@/lib/utils";

interface FloatingInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  labelClassName?: string;
}

export function FloatingInput({ label, className, labelClassName: _, id, ...props }: FloatingInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <div className="eco-campo">
      <label htmlFor={inputId} className="eco-etiqueta">
        {label}
      </label>
      <input id={inputId} type="text" className={cn("w-full px-4 py-3 border", className)} {...props} />
    </div>
  );
}
