import { cloneElement, isValidElement, type ReactElement } from "react";
import { cn } from "@/lib/cn";

type SlotProps = React.HTMLAttributes<HTMLElement> & { children?: React.ReactNode };

/**
 * Minimal `asChild` implementation: merges props and class names onto the single child element.
 */
export function Slot({ children, className, ...props }: SlotProps) {
  if (!isValidElement(children)) return null;
  const child = children as ReactElement<{ className?: string }>;
  return cloneElement(child, {
    ...props,
    ...child.props,
    className: cn(className, child.props.className),
  });
}
