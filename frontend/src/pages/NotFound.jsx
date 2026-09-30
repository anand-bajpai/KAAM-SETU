import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";

/**
 * Catch-all route. Without this, an unknown URL renders the layout with an
 * empty <main> and no explanation.
 */
function NotFound() {
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <Helmet>
        <title>Page not found | KaamSetu</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <p className="mb-2 text-5xl font-bold text-orange-500">404</p>
      <h1 className="mb-2 text-2xl font-semibold text-slate-900">Page not found</h1>
      <p className="mb-6 text-slate-600">
        The page you are looking for doesn&apos;t exist or may have been moved.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Link to="/" className="font-medium text-slate-900 underline">
          Back to home
        </Link>
        <Link to="/workers/search" className="font-medium text-slate-900 underline">
          Find a worker
        </Link>
      </div>
    </div>
  );
}

export default NotFound;
