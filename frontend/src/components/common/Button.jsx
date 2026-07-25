import { cn } from "../../utils/cn";

const VARIANT_CLASSES = {
  primary: "btn-primary",
  secondary: "btn-secondary",
  ghost: "btn-ghost",
};

/**
 * Universal CTA button. Renders as <a> when `href` is provided,
 * otherwise as <button>.
 */
function Button({
  children,
  variant = "primary",
  href,
  onClick,
  type = "button",
  icon: Icon,
  className = "",
  ariaLabel,
  ...rest
}) {
  const classes = cn(VARIANT_CLASSES[variant], className);

  const content = (
    <>
      {children}
      {Icon && <Icon aria-hidden="true" className="text-lg" />}
    </>
  );

  if (href) {
    return (
      <a href={href} className={classes} aria-label={ariaLabel} {...rest}>
        {content}
      </a>
    );
  }

  return (
    <button type={type} onClick={onClick} className={classes} aria-label={ariaLabel} {...rest}>
      {content}
    </button>
  );
}

export default Button;
