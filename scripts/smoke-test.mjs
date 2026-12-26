const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:8126').replace(/\/$/, '');
const expectations = [
  ['/', 200, 'We found you.'],
  ['/privacy.html', 200, 'Small surface.'],
  ['/terms.html', 200, 'Clear terms.'],
  ['/contact.html', 200, 'Send a signal.'],
  ['/iceland26', 200, 'The road is'],
  ['/iceland26/', 200, 'The road is'],
  ['/iceland26/access.html', 200, 'The road is'],
  ['/api/iceland26/health', 503, '"ready":false'],
  ['/api/iceland26', 401, 'Enter the shared trip code'],
  ['/robots.txt', 200, 'Sitemap: https://carboncaste.io/sitemap.xml'],
  ['/.well-known/security.txt', 200, 'admin@carboncaste.io'],
  ['/README.md', 404, 'This path ends here.'],
  ['/package.json', 404, 'This path ends here.'],
  ['/server/static-server.mjs', 404, 'This path ends here.'],
  ['/deploy/carboncaste-web.service', 404, 'This path ends here.'],
  ['/not-a-real-route', 404, 'This path ends here.'],
  ['/assembly-demo/', 200, 'CARBON CASTE INC.'],
  ['/assembly-demo/index.html', 200, 'CARBON CASTE INC.'],
  ['/assembly-demo/guide.css', 200, ''],
  ['/assembly-demo/guide.js', 200, ''],
  ['/assembly-demo/not-public.js', 404, 'This path ends here.'],
];

const failures = [];

for (const [path, expectedStatus, expectedText] of expectations) {
  try {
    const response = await fetch(`${baseUrl}${path}`);
    const body = await response.text();
    if (response.status !== expectedStatus) {
      failures.push(`${path}: expected HTTP ${expectedStatus}, received ${response.status}`);
    }
    if (!body.includes(expectedText)) {
      failures.push(`${path}: response is missing ${JSON.stringify(expectedText)}`);
    }
    if (path === '/' && !response.headers.get('content-security-policy')) {
      failures.push('/: Content-Security-Policy header is missing');
    }
    if (path === '/') {
      const csp = response.headers.get('content-security-policy') || '';
      const styleDirective = csp.split(';').find((directive) => directive.trim().startsWith('style-src')) || '';
      if (styleDirective.includes("'unsafe-inline'")) {
        failures.push('/: style-src must remain free of unsafe-inline');
      }
    }
    if (path.startsWith('/iceland26') || path.startsWith('/api/iceland26')) {
      const robots = response.headers.get('x-robots-tag') || '';
      if (!robots.includes('noindex')) failures.push(`${path}: must be marked noindex`);
    }
    if (path.startsWith('/assembly-demo') && response.status === 200) {
      const csp = response.headers.get('content-security-policy') || '';
      if (!csp.includes("script-src 'self';") || !csp.includes("style-src 'self';") || csp.includes("'unsafe-inline'")) failures.push(`${path}: hosted demo must preserve strict local-only CSP`);
    }
    if (path.startsWith('/iceland26')) {
      const csp = response.headers.get('content-security-policy') || '';
      const scriptDirective = csp.split(';').find((directive) => (
        directive.trim().startsWith('script-src')
      )) || '';
      if (scriptDirective.includes("'unsafe-inline'")) {
        failures.push(`${path}: private trip surface must not allow inline scripts`);
      }
    }
    if (path === '/api/iceland26' && response.headers.get('cache-control') !== 'no-store') {
      failures.push('/api/iceland26: shared state must not be cached');
    }
  } catch (error) {
    failures.push(`${path}: ${error.message}`);
  }
}

for (const path of [
  '/dist/..%2fserver/static-server.mjs',
  '/fonts/..%2fdeploy/carboncaste-web.service',
]) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: 'manual' });
  if (response.status !== 404) {
    failures.push(`${path}: encoded traversal must return HTTP 404, received ${response.status}`);
  }
}

for (const path of ['/assembly-demo/assembly-preview.gif', '/assembly-demo/part-preview.gif']) {
  const response = await fetch(`${baseUrl}${path}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const magic = new TextDecoder().decode(bytes.slice(0, 6));
  if (response.status !== 200 || response.headers.get('content-type') !== 'image/gif' || !magic.startsWith('GIF8')) failures.push(`${path}: expected a served GIF with image/gif MIME`);
}

const cover = await fetch(`${baseUrl}/assembly-demo/cover.png`);
const coverBytes = new Uint8Array(await cover.arrayBuffer());
if (cover.status !== 200 || cover.headers.get('content-type') !== 'image/png' || coverBytes.slice(0,8).join(',') !== '137,80,78,71,13,10,26,10') failures.push('assembly-demo cover: expected PNG bytes and MIME');

const privateTraversal = await fetch(
  `${baseUrl}/dist/..%2ficeland26/itinerary.json`,
  { redirect: 'manual' },
);
if (privateTraversal.status !== 302
    || !privateTraversal.headers.get('location')?.startsWith('/iceland26/access.html')) {
  failures.push('/dist/..%2ficeland26/itinerary.json: encoded traversal bypassed trip access');
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}

console.log(`HTTP smoke passed for ${expectations.length} routes at ${baseUrl}.`);
