import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FiArrowLeft } from "react-icons/fi";
import { useAuth } from "../context/AuthContext";
import PasswordInput from "../components/common/PasswordInput";
import { CUSTOMER_HOME } from "./mobileRoutes";

/**
 * Mobile "create account" for customers. The backend requires name, email,
 * phone and password (POST /auth/register), so all four are collected here.
 */
function MobileRegister() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;

  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: name === "phone" ? value.replace(/\D/g, "").slice(0, 10) : value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await register(form);
      navigate(from?.pathname || CUSTOMER_HOME, { replace: true, state: from?.state });
    } catch (err) {
      setError(err?.response?.data?.message || "Account nahi ban paya. Details check karein.");
    } finally {
      setSubmitting(false);
    }
  };

  const field = "w-full rounded-2xl border border-slate-300 bg-white px-4 py-3.5 text-navy-800 outline-none focus:border-navy-600";

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white px-5 pb-8 pt-[calc(1rem+env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={() => navigate("/welcome")}
        aria-label="Back"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-navy-800"
      >
        <FiArrowLeft className="h-5 w-5" />
      </button>

      <h1 className="mt-6 font-display text-2xl font-extrabold text-navy-800">Account banayein</h1>
      <p className="mt-1 text-sm text-slate-500">Booking aur tracking ke liye ek chhota sa profile.</p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Poora naam</label>
          <input name="name" required value={form.name} onChange={handleChange} className={field} autoComplete="name" />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
          <input
            type="email"
            name="email"
            required
            value={form.email}
            onChange={handleChange}
            className={field}
            autoComplete="email"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Mobile number</label>
          <div className="flex items-center gap-3 rounded-2xl border border-slate-300 px-4 py-3.5 focus-within:border-navy-600">
            <span className="font-display font-semibold text-slate-700">+91</span>
            <input
              type="tel"
              inputMode="numeric"
              name="phone"
              required
              value={form.phone}
              onChange={handleChange}
              autoComplete="tel-national"
              className="w-full bg-transparent text-navy-800 outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Password (kam se kam 8 characters)</label>
          <PasswordInput
            name="password"
            required
            minLength={8}
            value={form.password}
            onChange={handleChange}
            autoComplete="new-password"
            className="rounded-2xl"
            inputClassName="rounded-2xl border-slate-300 py-3.5 focus:border-navy-600"
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition disabled:opacity-60"
        >
          {submitting ? "Account ban raha hai…" : "Account banayein"}
        </button>
      </form>

      <p className="mt-auto pt-8 text-center text-sm text-slate-600">
        Pehle se account hai?{" "}
        <Link to="/login" state={{ from }} className="font-semibold text-navy-800">
          Log in karein
        </Link>
      </p>
    </div>
  );
}

export default MobileRegister;
