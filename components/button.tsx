import type { ComponentProps } from "react";

const LOOKS = {
  primary:
    "bg-ipe text-night hover:bg-[#ffd668] disabled:bg-line disabled:text-haze",
  quiet: "border border-lit text-mist hover:bg-line",
};

type Props = ComponentProps<"button"> & {
  look?: keyof typeof LOOKS;
  isBusy?: boolean;
};

export function Button({
  look = "primary",
  isBusy = false,
  className = "",
  ...rest
}: Props) {
  return (
    <button
      type="button"
      aria-busy={isBusy || undefined}
      className={`min-h-11 rounded-md px-4 py-2 font-bold transition-colors disabled:cursor-not-allowed ${isBusy ? "cursor-progress" : "cursor-pointer"} ${LOOKS[look]} ${className}`}
      {...rest}
    />
  );
}
