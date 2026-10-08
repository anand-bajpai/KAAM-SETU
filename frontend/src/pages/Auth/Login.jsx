import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth, ROLE_DASHBOARD_PATH } from "../../context/AuthContext";
import PasswordInput from "../../components/common/PasswordInput";
import GoogleAuthSection from "../../components/auth/GoogleAuthSection";
import { cn } from "../../utils/cn";

/**
 * PHASE 14F — single login form supporting both email+password and
 * phone+password, per the existing backend (POST /auth/login now
 * accepts `identifier`, detects email vs phone itself). This is the
 * SAME auth system/endpoint as before — only the identifier field
 * changed shape, nothing here talks to a second mechanism.
 */
function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState("email"); // "email" | "phone"
  const [form, setForm] = useState({ identifier: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const switchMode = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setForm((f) => ({ ...f, identifier: "" }));
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const loggedInUser = await login({ identifier: form.identifier, password: form.password });
      const redirectTo = location.state?.from?.pathname || ROLE_DASHBOARD_PATH[loggedInUser.role] || "/";
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err?.response?.data?.message || "Login failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-16">
      <h1 className="mb-6 text-2xl font-semibold text-slate-900">Log in to KaamSetu</h1>

      <GoogleAuthSection text="signin_with" />

      <div className="mb-5">
        <p className="mb-2 text-sm font-medium text-slate-700">Login with</p>
        <div className="inline-flex rounded-lg border border-slate-300 p-1">
          <button
            type="button"
            onClick={() => switchMode("email")}
            className={cn(
              "rounded-md px-4 py-1.5 text-sm font-medium transition",
              mode === "email" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
            )}
          >
            Email
          </button>
          <button
            type="button"
            onClick={() => switchMode("phone")}
            className={cn(
              "rounded-md px-4 py-1.5 text-sm font-medium transition",
              mode === "phone" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
            )}
          >
            Phone
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            {mode === "email" ? "Email" : "Phone Number"}
          </label>
          <input
            type={mode === "email" ? "email" : "tel"}
            name="identifier"
            required
            autoComplete={mode === "email" ? "email" : "tel"}
            placeholder={mode === "email" ? "you@example.com" : "e.g. 98765 43210"}
            value={form.identifier}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
          <PasswordInput
            name="password"
            required
            value={form.password}
            onChange={handleChange}
          />
          <div className="mt-1 text-right">
            <Link to="/forgot-password" className="text-xs font-medium text-slate-600 underline">
              Forgot password?
            </Link>
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-slate-900 px-4 py-2 font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          {submitting ? "Logging in…" : "Log in"}
        </button>
      </form>

      <p className="mt-6 text-sm text-slate-600">
        New here?{" "}
        <Link to="/register" className="font-medium text-slate-900 underline">
          Create a customer account
        </Link>{" "}
        or{" "}
        <Link to="/register-worker" className="font-medium text-slate-900 underline">
          register as a worker
        </Link>
        .
      </p>
    </div>
  );
}

export default Login;
