import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { FiUser, FiMail, FiPhone, FiMapPin, FiStar, FiCheckCircle, FiShield } from "react-icons/fi";

const ROLE_LABEL = {
  user: "Customer",
  worker: "Worker",
  admin: "Admin",
  super_admin: "Super Admin",
};

function Field({ icon: Icon, label, value }) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className="flex items-start gap-3 rounded-lg border border-slate-200 p-4">
      <Icon className="mt-0.5 flex-shrink-0 text-slate-400" />
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-0.5 break-words text-slate-900">{value}</p>
      </div>
    </div>
  );
}

/**
 * PHASE 14E — /account/profile. Reuses AuthContext's `user` (already
 * populated from GET /auth/me) rather than a new API call. Every field
 * shown comes directly from that object — no invented data, and no
 * password/credential fields rendered here.
 */
function Profile() {
  const { user } = useAuth();

  if (!user) return null;

  const worker = user.workerProfile;
  const admin = user.adminProfile;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <div className="mb-8 flex items-center gap-4">
        <span className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-full bg-orange-500 text-xl font-semibold text-white">
          {user.name
            ?.trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase())
            .join("")}
        </span>
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{user.name}</h1>
          <p className="text-sm font-medium uppercase tracking-wide text-orange-600">
            {ROLE_LABEL[user.role] || user.role}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field icon={FiMail} label="Email" value={user.email} />
        <Field icon={FiPhone} label="Phone" value={user.phone} />

        {user.role === "worker" && (
          <>
            <Field icon={FiMapPin} label="City" value={worker?.city} />
            <Field
              icon={FiUser}
              label="Categories"
              value={(worker?.categories || []).join(", ") || undefined}
            />
            <Field
              icon={FiStar}
              label="Rating"
              value={
                worker?.rating != null
                  ? `${worker.rating} / 5 (${worker.reviewCount ?? 0} review${
                      (worker.reviewCount ?? 0) === 1 ? "" : "s"
                    })`
                  : undefined
              }
            />
            <Field icon={FiCheckCircle} label="Completed jobs" value={worker?.completedJobs} />
            <Field
              icon={FiShield}
              label="Verification status"
              value={worker?.verificationStatus}
            />
            <Field
              icon={FiCheckCircle}
              label="Availability"
              value={worker?.isAvailable != null ? (worker.isAvailable ? "Available" : "Not available") : undefined}
            />
          </>
        )}

        {(user.role === "admin" || user.role === "super_admin") && (
          <>
            <Field
              icon={FiMapPin}
              label="Managed cities"
              value={(admin?.managedCities || []).join(", ") || (user.role === "super_admin" ? "Platform-wide" : undefined)}
            />
            <Field
              icon={FiShield}
              label="Permissions"
              value={(admin?.permissions || []).join(", ") || (user.role === "super_admin" ? "All (super admin)" : undefined)}
            />
          </>
        )}
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          to="/account/settings"
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
        >
          Go to settings
        </Link>
        <Link
          to="/account/change-password"
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
        >
          Change password
        </Link>
      </div>
    </div>
  );
}

export default Profile;
