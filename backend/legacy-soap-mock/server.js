// Mock of a legacy on-prem Java/SOAP "Transport Authority" service.
// Operation: VerifyDriver(licenseNo, dob, vehicleNo) -> { valid, reason, holderName }
// Demo rule: a license number ending in an even digit is valid, odd is invalid.
import http from 'node:http';

const PORT = 8088;
const tag = (xml, name) => xml.match(new RegExp(`<(?:\\w+:)?${name}>([^<]*)</(?:\\w+:)?${name}>`))?.[1]?.trim();
const esc = (s) => String(s).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

const envelope = (body) => `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ta="http://transport.gov.example/authority">
  <soapenv:Body>${body}</soapenv:Body>
</soapenv:Envelope>`;

http
  .createServer((req, res) => {
    if (req.method === 'GET' && req.url.endsWith('?wsdl')) {
      res.writeHead(200, { 'Content-Type': 'text/xml' });
      return res.end('<definitions name="TransportAuthorityService"><!-- VerifyDriver(licenseNo, dob, vehicleNo) --></definitions>');
    }
    if (req.method !== 'POST') {
      res.writeHead(405);
      return res.end();
    }
    let xml = '';
    req.on('data', (c) => (xml += c));
    req.on('end', () => {
      const licenseNo = tag(xml, 'licenseNo') || '';
      const vehicleNo = tag(xml, 'vehicleNo') || '';
      const lastDigit = Number(licenseNo.match(/(\d)\D*$/)?.[1]);
      const valid = Number.isInteger(lastDigit) && lastDigit % 2 === 0 && vehicleNo.length >= 6;
      const reason = valid ? 'OK' : !vehicleNo ? 'Vehicle RC not found' : 'License not found or expired';
      // Legacy systems are slow: simulate 300-1200 ms latency.
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' });
        res.end(envelope(`<ta:VerifyDriverResponse><ta:valid>${valid}</ta:valid><ta:reason>${esc(reason)}</ta:reason></ta:VerifyDriverResponse>`));
        console.log(`VerifyDriver license=****${licenseNo.slice(-4)} valid=${valid}`);
      }, 300 + Math.random() * 900);
    });
  })
  .listen(PORT, () => console.log(`Legacy SOAP mock on :${PORT}`));
