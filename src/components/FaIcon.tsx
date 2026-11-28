import type { HTMLAttributes } from "react";

export interface FaIconProps extends HTMLAttributes<HTMLElement> {
  name: string;
  className?: string;
  spin?: boolean;
}

export function FaIcon({ name, className = "", spin = false, ...props }: FaIconProps) {
  const iconClass = name.includes("fa-") ? name : `fa-solid fa-${name}`;
  return (
    <i
      className={`${iconClass} ${spin ? "fa-spin" : ""} ${className}`.trim()}
      aria-hidden="true"
      {...props}
    />
  );
}

export default FaIcon;
