import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { PAGES, LEGAL_UPDATED } from "./legalContent";

/**
 * Renders one of the static information pages from legalContent.js.
 * `page` is a key of PAGES (about, contact, terms, privacy, refund,
 * worker-agreement).
 */
function LegalPage({ page }) {
  const content = PAGES[page];
  if (!content) return null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
      <Helmet>
        <title>{content.title} | KaamSetu</title>
        <meta name="description" content={content.description} />
      </Helmet>

      <h1 className="text-2xl font-semibold text-slate-900 sm:text-3xl">{content.title}</h1>
      {content.updated && (
        <p className="mt-1 text-sm text-slate-500">Last updated: {LEGAL_UPDATED}</p>
      )}

      <div className="mt-8 space-y-6">
        {content.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="mb-2 text-lg font-semibold text-slate-900">{section.heading}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph} className="mb-2 text-sm leading-relaxed text-slate-700">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>

      <div className="mt-10 border-t border-slate-200 pt-6 text-sm">
        <Link to="/" className="inline-block py-2 font-medium text-slate-900 underline">
          Back to home
        </Link>
      </div>
    </div>
  );
}

export default LegalPage;
