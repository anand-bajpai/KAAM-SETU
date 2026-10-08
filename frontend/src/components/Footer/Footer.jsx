import { useState } from "react";
import { Link } from "react-router-dom";
import { FiFacebook, FiInstagram, FiTwitter, FiLinkedin, FiYoutube, FiSend } from "react-icons/fi";
import Container from "../common/Container";
import { useShowWorkerPromos } from "../../hooks/useShowWorkerPromos";
import { APP_NAME, APP_TAGLINE, FOOTER_LINKS, SOCIAL_LINKS, CONTACT } from "../../constants";

const SOCIAL_ICONS = {
  facebook: FiFacebook,
  instagram: FiInstagram,
  twitter: FiTwitter,
  linkedin: FiLinkedin,
  youtube: FiYoutube,
};

const PAYMENT_METHODS = ["UPI", "Visa", "Mastercard", "RuPay", "Net Banking"];

function FooterColumn({ title, links }) {
  const showWorkerPromos = useShowWorkerPromos();
  return (
    <div>
      <h3 className="font-display font-semibold text-white mb-3">{title}</h3>
      <ul className="space-y-2.5">
        {links.filter((l) => showWorkerPromos || !l.workerOnly).map((link) => (
          <li key={link.label}>
            {link.href.startsWith("/") && !link.href.includes("#") ? (
              <Link to={link.href} className="text-navy-300 hover:text-orange-400 text-sm transition-colors">
                {link.label}
              </Link>
            ) : (
              <a href={link.href} className="text-navy-300 hover:text-orange-400 text-sm transition-colors">
                {link.label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Footer() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email) return;
    // Newsletter API integration ready — wire to services/api.js
    setSubmitted(true);
    setEmail("");
  };

  return (
    <footer className="bg-navy-900 text-navy-200 pt-10 pb-6 sm:pt-12">
      <Container>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-x-6 gap-y-8 pb-8 sm:pb-10 border-b border-white/10">
          <div className="col-span-2">
            <a href="#top" className="flex items-center gap-2 font-display font-extrabold text-xl text-white">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500 text-navy-900">
                K
              </span>
              {APP_NAME}
            </a>
            <p className="mt-4 text-sm text-navy-300 max-w-xs">{APP_TAGLINE}</p>

            <form onSubmit={handleSubmit} className="mt-6 flex max-w-sm">
              <label htmlFor="newsletter-email" className="sr-only">
                Email address
              </label>
              <input
                id="newsletter-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                className="flex-1 rounded-l-full bg-white/10 border border-white/10 px-4 py-2.5 text-sm text-white placeholder:text-navy-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <button
                type="submit"
                aria-label="Subscribe to newsletter"
                className="rounded-r-full bg-orange-500 px-4 py-2.5 text-white hover:bg-orange-600 transition-colors"
              >
                <FiSend />
              </button>
            </form>
            {submitted && <p className="mt-2 text-xs text-orange-400">Thanks for subscribing!</p>}
          </div>

          <FooterColumn title="Company" links={FOOTER_LINKS.company} />
          <FooterColumn title="Support" links={FOOTER_LINKS.support} />
          <FooterColumn title="Legal" links={FOOTER_LINKS.legal} />
        </div>

        <div className="flex flex-col md:flex-row items-center justify-between gap-4 pt-6">
          <p className="text-sm text-navy-400 order-3 md:order-1">
            © {new Date().getFullYear()} {APP_NAME}. All rights reserved.
          </p>

          <div className="flex items-center gap-4 order-1 md:order-2">
            {SOCIAL_LINKS.map((social) => {
              const Icon = SOCIAL_ICONS[social.id];
              return (
                <a
                  key={social.id}
                  href={social.href}
                  aria-label={social.label}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-navy-300 hover:bg-orange-500 hover:text-white transition-colors"
                >
                  <Icon className="text-base" />
                </a>
              );
            })}
          </div>

          <div className="flex flex-wrap justify-center gap-2 text-xs text-navy-400 order-2 md:order-3">
            {PAYMENT_METHODS.map((method) => (
              <span key={method} className="rounded-md bg-white/5 px-2.5 py-1">
                {method}
              </span>
            ))}
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-navy-500">
          Support: {CONTACT.supportEmail} · {CONTACT.supportPhone}
        </p>
      </Container>
    </footer>
  );
}

export default Footer;
