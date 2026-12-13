// Opens Razorpay's checkout (web). Renders nothing; Razorpay draws its own payment window.
import { useEffect } from 'react';

let script;
const loadScript = () =>
  (script ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = ok;
    s.onerror = () => ((script = null), fail(new Error('Could not load Razorpay. Check your internet connection.')));
    document.body.appendChild(s);
  }));

/** options: Razorpay checkout options without handler/modal. onSuccess(response), onDismiss(), onError(error). */
export default function RazorpayCheckout({ options, onSuccess, onDismiss, onError }) {
  useEffect(() => {
    let rzp, finished = false; // after success/dismiss Razorpay has closed itself; don't close it again
    loadScript().then(
      () => {
        rzp = new window.Razorpay({ ...options, handler: (r) => ((finished = true), onSuccess(r)), modal: { ondismiss: () => ((finished = true), onDismiss()) } });
        rzp.open();
      },
      onError,
    );
    return () => !finished && rzp?.close?.();
  }, [options, onSuccess, onDismiss, onError]);
  return null;
}
