// Opens Razorpay's checkout (Android/iOS in Expo Go): the web checkout inside a full-screen WebView.
// ponytail: WebView checkout; switch to react-native-razorpay in a dev build for native UPI app hand-off.
import { Modal } from 'react-native';
import { WebView } from 'react-native-webview';

const page = (options) => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#fff"><script src="https://checkout.razorpay.com/v1/checkout.js"></script><script>
  const post = (m) => window.ReactNativeWebView.postMessage(JSON.stringify(m));
  const o = ${JSON.stringify(options).replace(/</g, '\\u003c')};
  o.handler = (r) => post({ type: 'success', r });
  o.modal = { ondismiss: () => post({ type: 'dismiss' }) };
  if (window.Razorpay) new Razorpay(o).open(); else post({ type: 'error', message: 'Could not load Razorpay. Check your internet connection.' });
</script></body></html>`;

export default function RazorpayCheckout({ options, onSuccess, onDismiss, onError }) {
  const onMessage = (e) => {
    const m = JSON.parse(e.nativeEvent.data);
    if (m.type === 'success') onSuccess(m.r);
    else if (m.type === 'dismiss') onDismiss();
    else onError(new Error(m.message));
  };
  return (
    <Modal visible animationType="slide" onRequestClose={onDismiss}>
      <WebView originWhitelist={['*']} source={{ html: page(options), baseUrl: 'https://checkout.razorpay.com' }} onMessage={onMessage} javaScriptEnabled />
    </Modal>
  );
}
