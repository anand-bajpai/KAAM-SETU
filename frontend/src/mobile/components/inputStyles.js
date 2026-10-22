/** Shared classes for booking inputs. text-base keeps iOS from zooming on focus. */
export const inputClass = (hasError) =>
  `w-full rounded-2xl border bg-white px-4 py-3 text-base text-navy-800 outline-none transition placeholder:text-slate-400 focus:border-navy-600 ${
    hasError ? "border-red-400" : "border-slate-300"
  }`;

