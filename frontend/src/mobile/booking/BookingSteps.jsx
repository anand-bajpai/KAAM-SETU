import { useState } from "react";
import { Link } from "react-router-dom";
import { FiCheck, FiCheckCircle, FiClock, FiCopy, FiUser } from "react-icons/fi";
import FormField from "../components/FormField";
import { inputClass } from "../components/inputStyles";
import { categoryIcon } from "../components/categoryIcon";
import { formatRupees, priceLabel } from "../catalog/serviceCatalog";
import { BOOKING_STEPS, FIELD_MAX } from "./bookingSteps";
import { useI18n } from "../i18n/useI18n";

/** Thin progress bar with the current step name. */
export function StepProgress({ current }) {
  const { t } = useI18n();
  const step = BOOKING_STEPS[current];
  return (
    <div className="px-4 pb-1 pt-4">
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>{t("book.progress", { current: current + 1, total: BOOKING_STEPS.length })}</span>
        <span className="text-navy-800">{t(`book.step.${step.key}`)}</span>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden="true">
        {BOOKING_STEPS.map((s, i) => (
          <span key={s.key} className={`h-1.5 rounded-full ${i <= current ? "bg-orange-500" : "bg-slate-200"}`} />
        ))}
      </div>
    </div>
  );
}

/** Step 1: which service, and what needs doing. */
export function ServiceStep({ categories, form, errors, onChange, serviceName, selectedItem }) {
  const { t } = useI18n();
  return (
    <div className="space-y-5">
      {serviceName && (
        <p className="rounded-2xl bg-orange-50 px-4 py-3 text-sm text-orange-900">{t("book.selectedService", { name: serviceName })}</p>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-navy-800">{t("book.chooseCategory")}</legend>
        <div className="grid grid-cols-2 gap-2.5">
          {categories.map((c) => {
            const Icon = categoryIcon(c.id);
            const selected = form.category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange({ category: c.id })}
                className={`flex items-center gap-2.5 rounded-2xl border px-3 py-3 text-left text-sm font-medium transition ${
                  selected ? "border-orange-500 bg-orange-50 text-navy-800" : "border-slate-200 bg-white text-navy-800 hover:border-slate-300"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0 text-navy-800" aria-hidden="true" />
                <span className="min-w-0 truncate">{c.name}</span>
                {selected && <FiCheck className="ml-auto h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        {errors.category && (
          <p role="alert" className="mt-1 text-xs font-medium text-red-600">
            {errors.category}
          </p>
        )}
        {selectedItem && <p className="mt-2 text-xs text-slate-500">{priceLabel(selectedItem, t)}</p>}
      </fieldset>

      <FormField id="description" label={t("book.workLabel")} error={errors.description} hint={t("book.workHint")}>
        <textarea
          id="description"
          name="description"
          rows={4}
          maxLength={FIELD_MAX.description}
          value={form.description}
          onChange={(e) => onChange({ description: e.target.value })}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? "description-error" : undefined}
          placeholder={t("book.workPlaceholder")}
          className={`${inputClass(Boolean(errors.description))} resize-none`}
        />
      </FormField>
    </div>
  );
}

/** Step 2: where the work is. */
export function AddressStep({ form, errors, onChange }) {
  const { t } = useI18n();
  return (
    <div className="space-y-5">
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-semibold text-navy-800">{t("book.detailsTitle")}</p>
        <FormField id="name" label={t("book.nameLabel")} error={errors.name} hint={t("book.detailsHint")}>
          <input
            id="name"
            name="name"
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            value={form.name}
            onChange={(e) => onChange({ name: e.target.value })}
            aria-invalid={Boolean(errors.name)}
            placeholder={t("book.namePlaceholder")}
            className={inputClass(Boolean(errors.name))}
          />
        </FormField>

        <FormField id="email" label={t("book.emailLabel")} error={errors.email}>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            enterKeyHint="next"
            value={form.email}
            onChange={(e) => onChange({ email: e.target.value })}
            aria-invalid={Boolean(errors.email)}
            placeholder={t("book.emailPlaceholder")}
            className={inputClass(Boolean(errors.email))}
          />
        </FormField>
      </div>

      <FormField id="address" label={t("book.addressLabel")} error={errors.address} hint={t("book.addressHint")}>
        <input
          id="address"
          name="address"
          autoComplete="street-address"
          autoCapitalize="words"
          enterKeyHint="next"
          value={form.address}
          onChange={(e) => onChange({ address: e.target.value })}
          aria-invalid={Boolean(errors.address)}
          aria-describedby={errors.address ? "address-error" : undefined}
          placeholder={t("book.addressPlaceholder")}
          className={inputClass(Boolean(errors.address))}
        />
      </FormField>

      <FormField id="city" label={t("book.cityLabel")} error={errors.city}>
        <input
          id="city"
          name="city"
          autoComplete="address-level2"
          autoCapitalize="words"
          enterKeyHint="done"
          value={form.city}
          onChange={(e) => onChange({ city: e.target.value })}
          aria-invalid={Boolean(errors.city)}
          aria-describedby={errors.city ? "city-error" : undefined}
          placeholder={t("book.cityPlaceholder")}
          className={inputClass(Boolean(errors.city))}
        />
      </FormField>
    </div>
  );
}

/** Step 3: when, and optionally a specific pro. Times are preferences; the pro confirms. */
export function ScheduleStep({ form, errors, onChange, pros, onLoadPros, workerId, onPickWorker, city, today, nowTime }) {
  const { t } = useI18n();
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <FormField id="scheduledDate" label={t("book.dateLabel")} error={errors.scheduledDate}>
          <input
            id="scheduledDate"
            type="date"
            min={today}
            value={form.scheduledDate}
            onChange={(e) => onChange({ scheduledDate: e.target.value })}
            aria-invalid={Boolean(errors.scheduledDate)}
            aria-describedby={errors.scheduledDate ? "scheduledDate-error" : undefined}
            className={inputClass(Boolean(errors.scheduledDate))}
          />
        </FormField>
        <FormField id="scheduledTime" label={t("book.timeLabel")} error={errors.scheduledTime}>
          <input
            id="scheduledTime"
            type="time"
            min={form.scheduledDate === today ? nowTime : undefined}
            value={form.scheduledTime}
            onChange={(e) => onChange({ scheduledTime: e.target.value })}
            aria-invalid={Boolean(errors.scheduledTime)}
            aria-describedby={errors.scheduledTime ? "scheduledTime-error" : undefined}
            className={inputClass(Boolean(errors.scheduledTime))}
          />
        </FormField>
      </div>
      <p className="flex items-start gap-2 text-xs text-slate-500">
        <FiClock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {t("book.timeNote")}
      </p>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <p className="font-display text-sm font-semibold text-navy-800">{t("book.proTitle")}</p>
        <p className="mt-1 text-xs text-slate-500">{t("book.proSub")}</p>

        {!pros && (
          <button
            type="button"
            onClick={onLoadPros}
            disabled={!city}
            className="mt-3 w-full rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-navy-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {city ? t("book.showPros") : t("book.addCityFirst")}
          </button>
        )}

        {pros && pros.status === "loading" && (
          <p className="mt-3 text-sm text-slate-500" role="status">
            {t("book.findingPros")}
          </p>
        )}

        {pros && pros.status === "error" && (
          <div className="mt-3 flex items-center justify-between gap-3 text-sm text-red-700">
            <span>{t("book.prosFailed")}</span>
            <button type="button" onClick={onLoadPros} className="font-semibold underline">
              {t("common.retry")}
            </button>
          </div>
        )}

        {pros && pros.status === "ready" && pros.list.length === 0 && (
          <p className="mt-3 text-sm text-slate-600">{t("book.noProsFree")}</p>
        )}

        {pros && pros.status === "ready" && pros.list.length > 0 && (
          <ul className="mt-3 space-y-2">
            {pros.list.map((w) => {
              const id = w._id || w.id;
              const picked = workerId === id;
              return (
                <li key={id}>
                  <div className="flex items-stretch gap-2">
                    <label className={`flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${picked ? "border-orange-500 bg-orange-50" : "border-slate-200 hover:border-slate-300"}`}>
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-navy-800">{w.name}</span>
                        <span className="block text-xs text-slate-500">
                          {w.reviewCount > 0 ? `★ ${Number(w.rating).toFixed(1)} · ` : `${t("detail.newOnKaamSetu")} · `}
                          {t(w.completedJobs === 1 ? "jobs.one" : "jobs.other", { count: w.completedJobs || 0 })}
                        </span>
                      </span>
                      <input
                        type="radio"
                        name="worker"
                        checked={picked}
                        onChange={() => onPickWorker(id)}
                        className="h-4 w-4 accent-orange-500"
                      />
                    </label>
                    <Link
                      to={`/app/workers/${id}`}
                      className="flex shrink-0 items-center rounded-xl border border-slate-200 px-3 text-xs font-semibold text-navy-800"
                    >
                      {t("work.seeWork")}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {workerId && pros?.status === "ready" && (
          <button type="button" onClick={() => onPickWorker("")} className="mt-3 text-xs font-semibold text-slate-600 underline">
            {t("book.clearPro")}
          </button>
        )}
      </div>
    </div>
  );
}

/** Step 4: everything the customer is agreeing to, before anything is sent. */
export function ReviewStep({ form, categoryName, serviceName, pro, startingPrice }) {
  const { t, locale } = useI18n();
  const dateText = form.scheduledTime
    ? t("book.review.dateTime", { date: formatDate(form.scheduledDate, locale), time: form.scheduledTime })
    : formatDate(form.scheduledDate, locale);
  const rows = [
    [t("book.review.category"), categoryName],
    serviceName && [t("book.review.service"), serviceName],
    [t("book.review.work"), form.description.trim()],
    [t("book.review.address"), `${form.address.trim()}, ${form.city.trim()}`],
    [t("book.review.date"), dateText],
    [t("book.review.pro"), pro ? pro.name : t("book.review.autoMatched")],
  ].filter(Boolean);

  return (
    <div className="space-y-5">
      <dl className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[6rem_1fr] gap-3 px-4 py-3 text-sm">
            <dt className="text-slate-500">{label}</dt>
            <dd className="min-w-0 break-words font-medium text-navy-800">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <p className="font-display text-sm font-semibold text-navy-800">{t("book.priceTitle")}</p>
        <p className="mt-2 text-sm text-slate-600">
          {startingPrice != null ? t("book.startingAt", { amount: formatRupees(startingPrice) }) : t("book.priceAfter")}
        </p>
        <p className="mt-2 text-sm text-slate-600">{t("book.noPayment")}</p>
      </div>

      <p className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">{t("book.reviewNote")}</p>
    </div>
  );
}

/** Confirmation. Only rendered after the backend has created the booking. */
export function BookingSuccess({ booking }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const copyReference = async () => {
    try {
      await navigator.clipboard.writeText(String(booking._id));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const status = booking.status || "pending";

  return (
    <div className="flex flex-col items-center px-4 pb-10 pt-10 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-green-50 text-green-600">
        <FiCheckCircle className="h-9 w-9" aria-hidden="true" />
      </span>
      <h1 className="mt-5 font-display text-xl font-bold text-navy-800">{t("success.title")}</h1>
      <p className="mt-2 max-w-xs text-sm text-slate-600">{t("success.body")}</p>

      <div className="mt-6 w-full rounded-2xl border border-slate-200 bg-white p-4 text-left">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t("success.ref")}</p>
        <p className="mt-1 break-all font-mono text-sm font-semibold text-navy-800">{booking._id}</p>
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-xs text-slate-500">
            <FiUser className="h-3.5 w-3.5" aria-hidden="true" />
            {t("success.status", { status: t(`status.${status}`) })}
          </p>
          <button
            type="button"
            onClick={copyReference}
            className="inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-navy-800 underline"
          >
            <FiCopy className="h-3.5 w-3.5" aria-hidden="true" />
            {copied ? t("success.copied") : t("success.copy")}
          </button>
        </div>
      </div>

      <div className="mt-6 grid w-full gap-3">
        <Link to="/app/bookings" replace className="rounded-2xl bg-orange-500 py-3.5 font-display font-semibold text-white shadow-glow">
          {t("success.viewBookings")}
        </Link>
        <Link to="/app" replace className="rounded-2xl border border-navy-200 py-3.5 font-display font-semibold text-navy-800">
          {t("success.home")}
        </Link>
      </div>
    </div>
  );
}

function formatDate(iso, locale = "en-IN") {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}
