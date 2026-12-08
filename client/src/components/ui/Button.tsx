import React from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "compact";

const VARIANT_MAP: Record<ButtonVariant, string> = {
  primary: "ui-btn-primary",
  secondary: "ui-btn-secondary",
  ghost: "ui-btn-ghost",
  danger: "ui-btn-danger",
  compact: "ui-btn-compact bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/15",
};

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
}) {
  return (
    <button type={type} className={`${VARIANT_MAP[variant]} ${className}`.trim()} {...rest}>
      {children}
    </button>
  );
}

export function IconButton({
  size = "md",
  surface = "subtle",
  className = "",
  type = "button",
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  size?: "sm" | "md";
  surface?: "subtle" | "accent" | "plain" | "danger";
}) {
  const sizeClass = size === "sm" ? "ui-icon-btn-sm" : "ui-icon-btn";
  const surfaceClass =
    surface === "accent"
      ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-95"
      : surface === "danger"
      ? "text-danger hover:bg-danger/15"
      : surface === "plain"
      ? "text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/10"
      : "bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20";

  return (
    <button type={type} className={`${sizeClass} ${surfaceClass} ${className}`.trim()} {...rest}>
      {children}
    </button>
  );
}
