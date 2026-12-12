import { useEffect, useRef } from 'react';
import { MAP_HTML } from './mapHtml';

/** Leaflet map (web). Props: routes [{points, color, dashed}], markers [{lat,lng,label,color}], car {lat,lng}, height. */
export default function Map({ height = 260, routes, markers, car }) {
  const frame = useRef(null);
  const json = JSON.stringify({ rsMap: true, routes, markers, car });
  const send = () => frame.current?.contentWindow?.postMessage(JSON.parse(json), '*');
  useEffect(send, [json]);
  return (
    <iframe
      ref={frame}
      title="Route map"
      srcDoc={MAP_HTML}
      onLoad={send}
      style={{ border: '2px solid #1C1917', boxSizing: 'border-box', width: '100%', height, borderRadius: 18, display: 'block', boxShadow: '4px 4px 0px #1C1917' }}
    />
  );
}
