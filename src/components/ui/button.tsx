import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "./slot";
import { cn } from "@/lib/cn";

export const buttonVariants = cva(
  [
    "relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap",
    "rounded-md font-medium transition-[background-color,border-color,color,box-shadow,transform]",
    "duration-200 ease-out-expo active:translate-y-px",
    "disabled:pointer-events-none disabled:opacity-45",
    "[&_svg]:size-4 [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-ember-500 text-ink-950 shadow-[0_1px_0_0_rgb(255_255_255/0.25)_inset] hover:bg-ember-400 hover:shadow-glow",
        secondary:
          "border border-line-strong bg-ink-800 text-fg hover:border-white/20 hover:bg-ink-750",
        ghost: "text-fg-muted hover:bg-white/5 hover:text-fg",
        danger: "border border-danger/30 bg-danger-bg text-danger hover:border-danger/60",
        link: "h-auto px-0 text-ember-400 underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4 text-sm",
        lg: "h-11 px-5 text-sm",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Render the single child element (e.g. a Link) with button styles instead of a <button>. */
    asChild?: boolean;
  };

/**
 * Defaults to type="button" so a button inside a form never submits it by accident; pass
 * type="submit" explicitly for submit buttons.
 */
export function Button({ className, variant, size, asChild, type, ...props }: ButtonProps) {
  if (asChild) return <Slot className={cn(buttonVariants({ variant, size }), className)} {...props} />;
  return <button type={type ?? "button"} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
