import { Link } from "react-router-dom";

function Unauthorized() {
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <h1 className="mb-2 text-2xl font-semibold text-slate-900">Access denied</h1>
      <p className="mb-6 text-slate-600">You don&apos;t have permission to view this page.</p>
      <Link to="/" className="font-medium text-slate-900 underline">
        Back to home
      </Link>
    </div>
  );
}

export default Unauthorized;
