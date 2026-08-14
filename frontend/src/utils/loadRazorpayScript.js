const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

let loadPromise = null;

/**
 * Loads the Razorpay Checkout script once and caches the promise, so
 * multiple payment attempts in the same session don't inject the
 * script tag repeatedly. Resolves to `true`/`false` rather than
 * throwing, since callers just need to know whether `window.Razorpay`
 * is now available.
 */
export function loadRazorpayScript() {
  if (window.Razorpay) return Promise.resolve(true);
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.onload = () => resolve(true);
    script.onerror = () => {
      loadPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return loadPromise;
}

export default loadRazorpayScript;
