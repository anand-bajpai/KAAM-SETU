import { forwardRef, useState } from "react";
import { FiEye, FiEyeOff } from "react-icons/fi";
import { cn } from "../../utils/cn";

/**
 * PHASE 14E — password input with a show/hide toggle icon.
 *
 * Drop-in replacement for `<input type="password" ... />` — accepts the
 * same props (name, value, onChange, required, minLength, etc.) and just
 * renders the eye icon inside the field. Never logs or persists the
 * value itself; visibility is purely local component state.
 */
const PasswordInput = forwardRef(function PasswordInput(
  { className = "", inputClassName = "", ...rest },
  ref
) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={cn("relative", className)}>
      <input
        ref={ref}
        type={visible ? "text" : "password"}
        className={cn(
          "w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 outline-none focus:border-slate-500",
          inputClassName
        )}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        tabIndex={0}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 transition hover:text-slate-800"
      >
        {visible ? <FiEyeOff className="h-4 w-4" /> : <FiEye className="h-4 w-4" />}
      </button>
    </div>
  );
});

export default PasswordInput;
