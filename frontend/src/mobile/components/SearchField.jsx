import { FiSearch, FiX } from "react-icons/fi";
import { useI18n } from "../i18n/useI18n";

/** Full-width rounded search input with a clear button. Shared by Home and Services. */
function SearchField({ value, onChange, placeholder, label }) {
  const { t } = useI18n();
  const hint = placeholder ?? t("services.search");
  const name = label ?? t("home.searchLabel");
  return (
    <label className="flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2.5 text-slate-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500">
      <FiSearch className="h-5 w-5 shrink-0" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={hint}
        aria-label={name}
        enterKeyHint="search"
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-base text-navy-800 outline-none placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t("common.clearSearch")}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-300/60 text-slate-700"
        >
          <FiX className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </label>
  );
}

export default SearchField;
