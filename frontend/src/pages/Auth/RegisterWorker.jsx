import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import PasswordInput from "../../components/common/PasswordInput";
import { useBookableCategories } from "../../hooks/useBookableCategories";

function RegisterWorker() {
  const bookableCategories = useBookableCategories();
  const { registerAsWorker } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    city: "",
    categoriesInput: "", // comma-separated, split before submit
    bio: "",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const categories = form.categoriesInput
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);

      await registerAsWorker({
        name: form.name,
        email: form.email,
        phone: form.phone,
        password: form.password,
        city: form.city,
        categories,
        bio: form.bio,
      });
      navigate("/worker/dashboard", { replace: true });
    } catch (err) {
      setError(err?.response?.data?.message || "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-16">
      <h1 className="mb-2 text-2xl font-semibold text-slate-900">Register as a worker</h1>
      <p className="mb-6 text-sm text-slate-600">
        Your profile will be reviewed by an admin before you can accept jobs.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Full name</label>
          <input
            name="name"
            required
            value={form.name}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
          <input
            type="email"
            name="email"
            required
            value={form.email}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Phone (optional)</label>
          <input
            name="phone"
            value={form.phone}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
          <PasswordInput
            name="password"
            required
            minLength={8}
            value={form.password}
            onChange={handleChange}
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">City</label>
          <input
            name="city"
            required
            value={form.city}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Service categories (comma-separated)
          </label>
          <input
            name="categoriesInput"
            required
            placeholder="electrician, ac-repair"
            value={form.categoriesInput}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
          <p className="mt-1 text-xs text-slate-500">
            Available: {bookableCategories.map((c) => c.name).join(", ")}
          </p>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Short bio (optional)</label>
          <textarea
            name="bio"
            rows={3}
            value={form.bio}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-slate-900 px-4 py-2 font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          {submitting ? "Submitting…" : "Register as worker"}
        </button>
      </form>

      <p className="mt-6 text-sm text-slate-600">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-slate-900 underline">
          Log in
        </Link>
        .
      </p>
    </div>
  );
}

export default RegisterWorker;
