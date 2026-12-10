import type { InputHTMLAttributes } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & { label: string };

// A labelled input. `...rest` passes through type, value, onChange, required, etc.
export default function TextField({ label, id, ...rest }: Props) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-zinc-300">
        {label}
      </label>
      <input
        id={id}
        className="w-full rounded-lg border border-white/10 bg-[#1A1A20] px-3 py-2 text-sm text-[#E4E4E7] outline-none transition focus:border-[#F5C518]"
        {...rest}
      />
    </div>
  );
}
