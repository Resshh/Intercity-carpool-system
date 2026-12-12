import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { MAP_HTML } from './mapHtml';

/** Leaflet map (Android/iOS) in a WebView. Same props as Map.web.js. */
export default function Map({ height = 260, routes, markers, car }) {
  const web = useRef(null);
  const json = JSON.stringify({ rsMap: true, routes, markers, car });
  const send = () => web.current?.injectJavaScript(`update(${json}); true;`);
  useEffect(send, [json]);
  return (
    <View style={{ height, borderRadius: 18, overflow: 'hidden', borderWidth: 2, borderColor: '#1C1917' }}>
      <WebView ref={web} originWhitelist={['*']} source={{ html: MAP_HTML, baseUrl: 'https://ridesync.app' }} onLoadEnd={send} />
    </View>
  );
}
