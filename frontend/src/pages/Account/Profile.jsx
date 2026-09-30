import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import * as authService from "../../services/authService";
import * as workerService from "../../services/workerService";
import {
  FiUser,
  FiMail,
  FiPhone,
  FiMapPin,
  FiStar,
  FiCheckCircle,
  FiXCircle,
  FiShield,
  FiEdit2,
  FiCamera,
  FiTrash2,
  FiX,
} from "react-icons/fi";

const ROLE_LABEL = {
  user: "Customer",
  worker: "Worker",
  admin: "Admin",
  super_admin: "Super Admin",
};

function initials(name) {
  return (name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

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
 * Photo section — view + upload/change/remove with preview.
 * Talks directly to POST/DELETE /auth/profile/photo (Cloudinary,
 * PHASE 14F). If Cloudinary isn't configured server-side, the API
 * returns a clear 503 that this surfaces as an error rather than
 * pretending the upload worked.
 */
function ProfilePhoto({ user, onUpdated }) {
  const fileInputRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");

    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file (JPEG, PNG, WEBP, or GIF).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be smaller than 5MB.");
      return;
    }

    const localPreview = URL.createObjectURL(file);
    setPreview(localPreview);
    setUploading(true);
    setProgress(0);

    try {
      const { user: updatedUser } = await authService.uploadProfilePhoto(file, (evt) => {
        if (evt.total) setProgress(Math.round((evt.loaded / evt.total) * 100));
      });
      onUpdated(updatedUser);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not upload photo.");
    } finally {
      setUploading(false);
      URL.revokeObjectURL(localPreview);
      setPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemove = async () => {
    setError("");
    setUploading(true);
    try {
      const { user: updatedUser } = await authService.removeProfilePhoto();
      onUpdated(updatedUser);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not remove photo.");
    } finally {
      setUploading(false);
    }
  };

  const displaySrc = preview || user.profileImage || null;

  return (
    <div className="flex items-center gap-4">
      <div className="relative flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-500 text-xl font-semibold text-white">
        {displaySrc ? (
          <img src={displaySrc} alt={user.name} className="h-full w-full object-cover" />
        ) : (
          initials(user.name)
        )}
        {uploading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-xs text-white">
            {progress}%
          </div>
        )}
      </div>

      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{user.name}</h1>
        <p className="text-sm font-medium uppercase tracking-wide text-orange-600">
          {ROLE_LABEL[user.role] || user.role}
        </p>

        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            <FiCamera />
            {user.profileImage ? "Change Photo" : "Upload Photo"}
          </button>
          {user.profileImage && (
            <button
              type="button"
              onClick={handleRemove}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-60"
            >
              <FiTrash2 />
              Remove Photo
            </button>
          )}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleFileChange}
        />
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
    </div>
  );
}

/**
 * PHASE 14F — /account/profile. View + edit.
 *
 * Editable (self only, any role): name, phone, profile photo.
 * Worker additionally editable: city, bio, skills, experience,
 * address, categories — via the existing PATCH /workers/me.
 *
 * Never editable here: role, permissions, verification status,
 * rating, completedJobs, managedCities, or any other server-
 * controlled field — none of those are ever sent from this form.
 */
function Profile() {
  const { user, setUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const worker = user?.workerProfile;
  const admin = user?.adminProfile;

  const [form, setForm] = useState(() => ({
    name: user?.name || "",
    phone: user?.phone || "",
    city: worker?.city || "",
    bio: worker?.bio || "",
    address: worker?.address || "",
    experience: worker?.experience ?? 0,
    skillsInput: (worker?.skills || []).join(", "),
    categoriesInput: (worker?.categories || []).join(", "),
  }));

  if (!user) return null;

  const startEditing = () => {
    setForm({
      name: user.name || "",
      phone: user.phone || "",
      city: worker?.city || "",
      bio: worker?.bio || "",
      address: worker?.address || "",
      experience: worker?.experience ?? 0,
      skillsInput: (worker?.skills || []).join(", "),
      categoriesInput: (worker?.categories || []).join(", "),
    });
    setError("");
    setEditing(true);
  };

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      // Basic identity fields — every role.
      const { user: afterProfile } = await authService.updateProfile({
        name: form.name,
        phone: form.phone,
      });

      let finalUser = afterProfile;

      // Worker-specific fields — reuses PATCH /workers/me.
      if (user.role === "worker") {
        const { worker: afterWorker } = await workerService.updateMyWorkerProfile({
          city: form.city,
          bio: form.bio,
          address: form.address,
          experience: Number(form.experience) || 0,
          skills: form.skillsInput
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          categories: form.categoriesInput
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        });
        finalUser = afterWorker;
      }

      setUser(finalUser);
      setEditing(false);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not save changes.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <ProfilePhoto user={user} onUpdated={setUser} />

        {!editing && (
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
          >
            <FiEdit2 />
            Edit profile
          </button>
        )}
      </div>

      {editing ? (
        <form onSubmit={handleSave} className="space-y-4 rounded-lg border border-slate-200 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Full name</label>
              <input
                name="name"
                required
                minLength={2}
                value={form.name}
                onChange={handleChange}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Phone</label>
              <input
                name="phone"
                type="tel"
                value={form.phone}
                onChange={handleChange}
                placeholder="e.g. 98765 43210"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
              />
            </div>
          </div>

          {user.role === "worker" && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">City</label>
                  <input
                    name="city"
                    value={form.city}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Experience (years)</label>
                  <input
                    name="experience"
                    type="number"
                    min={0}
                    value={form.experience}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Service categories (comma-separated)
                </label>
                <input
                  name="categoriesInput"
                  value={form.categoriesInput}
                  onChange={handleChange}
                  placeholder="electrician, ac-repair"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Skills (comma-separated)</label>
                <input
                  name="skillsInput"
                  value={form.skillsInput}
                  onChange={handleChange}
                  placeholder="wiring, fan-repair"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Address</label>
                <input
                  name="address"
                  value={form.address}
                  onChange={handleChange}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Bio</label>
                <textarea
                  name="bio"
                  rows={3}
                  maxLength={1000}
                  value={form.bio}
                  onChange={handleChange}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
                />
              </div>
            </>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <FiX />
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field icon={FiMail} label="Email" value={user.email} />
          <div className="flex items-start gap-3 rounded-lg border border-slate-200 p-4">
            {user.isVerified ? (
              <FiCheckCircle className="mt-0.5 flex-shrink-0 text-green-500" />
            ) : (
              <FiXCircle className="mt-0.5 flex-shrink-0 text-amber-500" />
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Email status</p>
              <p className="mt-0.5 break-words text-slate-900">
                {user.isVerified ? "Verified" : "Not verified"}
              </p>
            </div>
          </div>

          <Field icon={FiPhone} label="Phone" value={user.phone} />

          {user.role === "worker" && (
            <>
              <Field icon={FiMapPin} label="City" value={worker?.city} />
              <Field
                icon={FiUser}
                label="Categories"
                value={(worker?.categories || []).join(", ") || undefined}
              />
              <Field icon={FiUser} label="Skills" value={(worker?.skills || []).join(", ") || undefined} />
              <Field icon={FiUser} label="Experience" value={worker?.experience != null ? `${worker.experience} years` : undefined} />
              <Field icon={FiMapPin} label="Address" value={worker?.address} />
              <Field icon={FiUser} label="Bio" value={worker?.bio} />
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
              <Field icon={FiShield} label="Verification status" value={worker?.verificationStatus} />
              <Field
                icon={FiCheckCircle}
                label="Availability"
                value={worker?.isAvailable != null ? (worker.isAvailable ? "Available" : "Not available") : undefined}
              />
            </>
          )}

          {(user.role === "admin" || user.role === "super_admin") && (
            <>
              <Field icon={FiShield} label="Role" value={ROLE_LABEL[user.role] || user.role} />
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
      )}

      {!editing && (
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
      )}
    </div>
  );
}

export default Profile;
