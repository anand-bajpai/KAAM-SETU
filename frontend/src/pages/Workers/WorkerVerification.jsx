import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FiArrowLeft, FiCheckCircle, FiUpload, FiFileText, FiAlertCircle } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import * as workerService from "../../services/workerService";
import { cn } from "../../utils/cn";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

/**
 * The documents a worker can upload. `id` must match the backend's
 * WORKER_DOCUMENT_TYPES. Aadhaar is the only one required to complete
 * verification; the others help an admin approve faster.
 */
const DOCUMENTS = [
  {
    id: "aadhaar",
    label: "Aadhaar card",
    hint: "Clear photo or PDF of the front side.",
    required: true,
  },
  {
    id: "pan",
    label: "PAN card",
    hint: "Optional. Helps confirm your identity.",
    required: false,
  },
  {
    id: "certificate",
    label: "Skill certificate",
    hint: "Optional. Training or work experience certificate.",
    required: false,
  },
];

const STATUS_COPY = {
  pending: "Upload your documents so our team can review your profile.",
  under_review: "Our team is reviewing your profile and documents.",
  approved: "Your profile is verified. You can accept jobs.",
  rejected: "Your application was rejected. Contact support if you think this is a mistake.",
  suspended: "Your account is suspended. Contact support for help.",
};

const fmtDate = (value) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "";

function DocumentRow({ doc, uploaded, busy, progress, disabled, onPick }) {
  const inputRef = useRef(null);
  return (
    <li className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
          uploaded ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"
        )}
      >
        {uploaded ? <FiCheckCircle aria-hidden="true" /> : <FiFileText aria-hidden="true" />}
      </span>

      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-navy-800">
          {doc.label}
          {doc.required ? (
            <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-700">
              Required
            </span>
          ) : null}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">{doc.hint}</p>
        <p className={cn("mt-1 text-xs font-medium", uploaded ? "text-emerald-700" : "text-slate-400")}>
          {uploaded ? `Uploaded ${fmtDate(uploaded.uploadedAt)}` : "Not uploaded yet"}
        </p>

        {busy && (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-orange-500 transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      <div className="shrink-0">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="hidden"
          onChange={(e) => onPick(doc.id, e)}
          aria-label={`Choose file for ${doc.label}`}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60",
            uploaded
              ? "border border-slate-300 text-slate-700 hover:bg-slate-50"
              : "bg-orange-500 text-white hover:bg-orange-600"
          )}
        >
          <FiUpload aria-hidden="true" />
          {busy ? `${progress}%` : uploaded ? "Replace" : "Upload"}
        </button>
      </div>
    </li>
  );
}

/**
 * Worker document verification. The worker uploads identity and skill
 * documents here; uploading the same type again replaces the old file.
 * Files are stored privately and used only for verification.
 */
function WorkerVerification() {
  const { user } = useAuth();
  const status = user?.workerProfile?.verificationStatus || "pending";

  const [uploads, setUploads] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    workerService
      .listMyDocuments()
      .then((data) => {
        if (!active) return;
        const byType = Object.fromEntries((data.documents || []).map((d) => [d.docType, d]));
        setUploads(byType);
      })
      .catch(() => {
        if (active) setError("Could not load your documents. Please refresh the page.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePick = async (docId, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const doc = DOCUMENTS.find((d) => d.id === docId);
    setError("");
    setNotice("");

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Only JPEG, PNG, WEBP images or PDF files are allowed.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("File must be smaller than 5MB.");
      return;
    }

    setBusyId(docId);
    setProgress(0);
    try {
      const { document } = await workerService.uploadMyDocument(docId, file, (e) => {
        if (e.total) setProgress(Math.round((e.loaded * 100) / e.total));
      });
      setUploads((prev) => ({ ...prev, [docId]: document }));
      setNotice(`${doc.label} uploaded.`);
    } catch (err) {
      setError(err?.response?.data?.message || "Upload failed. Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  const requiredDone = DOCUMENTS.filter((d) => d.required).every((d) => uploads[d.id]);

  return (
    <div className="mx-auto max-w-xl px-4 py-5 sm:py-8">
      <Link
        to="/worker/dashboard#profile"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy-600 hover:text-orange-600"
      >
        <FiArrowLeft aria-hidden="true" /> Back to profile
      </Link>

      <h1 className="font-display text-xl font-bold text-navy-800 sm:text-2xl">Verify your profile</h1>
      <p className="mt-1 text-sm text-slate-500">
        Upload your documents so we can verify you before you accept jobs.
      </p>

      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current status</p>
        <p className="mt-1 text-sm font-medium capitalize text-navy-800">{status.replace("_", " ")}</p>
        <p className="mt-1 text-sm text-slate-600">{STATUS_COPY[status] || STATUS_COPY.pending}</p>
        <p
          className={cn(
            "mt-3 flex items-center gap-2 text-xs font-medium",
            requiredDone ? "text-emerald-700" : "text-amber-700"
          )}
        >
          {requiredDone ? (
            <>
              <FiCheckCircle aria-hidden="true" /> Required documents uploaded
            </>
          ) : (
            <>
              <FiAlertCircle aria-hidden="true" /> Upload your Aadhaar card to complete verification
            </>
          )}
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && !error && (
        <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          {notice}
        </p>
      )}

      <ul className="mt-4 space-y-3">
        {DOCUMENTS.map((doc) => (
          <DocumentRow
            key={doc.id}
            doc={doc}
            uploaded={uploads[doc.id]}
            busy={busyId === doc.id}
            progress={progress}
            disabled={loading || busyId !== null}
            onPick={handlePick}
          />
        ))}
      </ul>

      <p className="mt-5 text-center text-xs text-slate-400">
        Accepted: JPEG, PNG, WEBP or PDF, up to 5MB each. Uploading again replaces the file.
      </p>
    </div>
  );
}

export default WorkerVerification;
