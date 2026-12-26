const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
let loadPromise = null;

export function loadRazorpayScript() {
  if (window.Razorpay) return Promise.resolve(true);
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    function finish(loaded) {
      clearTimeout(timeout);
      script.onload = script.onerror = null;
      if (!loaded) {
        script.remove();
        loadPromise = null;
      }
      resolve(loaded);
    }
    const timeout = setTimeout(() => finish(false), 12000);
    script.src = SCRIPT_SRC;
    script.onload = () => finish(Boolean(window.Razorpay));
    script.onerror = () => finish(false);
    document.body.appendChild(script);
  });
  return loadPromise;
}

export default loadRazorpayScript;
