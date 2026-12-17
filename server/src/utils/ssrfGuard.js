import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const NATIVE_FETCH = globalThis.fetch;
const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 256 * 1024; // 256 KB cap for health-check responses

/**
 * Check whether an IPv4 or IPv6 address belongs to loopback, private,
 * link-local, multicast, or cloud-metadata ranges.
 */
export function isPrivateOrReservedIp(ip) {
  const normalized = ip.replace(/^::ffff:/i, '');
  const family = net.isIP(normalized);
  if (!family) return true;

  if (family === 4) {
    const parts = normalized.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & AWS/GCP metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  const lower = normalized.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA fc00::/7
  if (lower.startsWith('fe80') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true; // link-local fe80::/10
  }
  if (lower.startsWith('ff')) return true; // multicast
  return false;
}

/**
 * Validate a URL string and resolve its DNS records to ensure it does not
 * target private, loopback, link-local, or metadata IP addresses.
 */
export async function validateSafeUrl(rawUrl, lookupFn = dns.lookup) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are allowed.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Blocked unsafe hostname.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Blocked private or reserved IP address.');
    }
    parsed.resolvedRecord = { address: hostname, family: net.isIP(hostname) };
    return parsed;
  }

  const records = await lookupFn(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve hostname.');
  }

  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Hostname resolved to a blocked private or reserved IP.');
    }
  }

  parsed.resolvedRecord = {
    address: records[0].address,
    family: records[0].family || net.isIP(records[0].address) || 4,
  };
  return parsed;
}

function pinnedRequest(parsed, options = {}) {
  const lib = parsed.protocol === 'https:' ? https : http;
  const record = parsed.resolvedRecord;
  const timeoutMs = 5000;

  return new Promise((resolve, reject) => {
    const req = lib.request(
      parsed,
      {
        method: options.method || 'GET',
        headers: options.headers || {},
        timeout: timeoutMs,
        lookup: record
          ? (_host, opts, cb) => {
              if (opts && opts.all) {
                return cb(null, [{ address: record.address, family: record.family }]);
              }
              return cb(null, record.address, record.family);
            }
          : undefined,
      },
      (res) => {
        const chunks = [];
        let totalBytes = 0;
        res.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes <= MAX_BODY_BYTES) {
            chunks.push(chunk);
          }
        });
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const status = res.statusCode || 0;
          resolve({
            status,
            ok: status >= 200 && status < 300,
            headers: {
              get(name) {
                const val = res.headers[String(name).toLowerCase()];
                return Array.isArray(val) ? val[0] : (val ?? null);
              },
            },
            async json() {
              return JSON.parse(buf.toString('utf8'));
            },
            async text() {
              return buf.toString('utf8');
            },
          });
        });
      }
    );

    if (options.signal) {
      if (options.signal.aborted) {
        req.destroy(options.signal.reason || new Error('Aborted'));
        return;
      }
      options.signal.addEventListener(
        'abort',
        () => req.destroy(options.signal.reason || new Error('Aborted')),
        { once: true }
      );
    }

    req.on('timeout', () => {
      const err = new Error('Request timed out');
      err.name = 'TimeoutError';
      req.destroy(err);
    });
    req.on('error', reject);
    req.end();
  });
}

/**
 * Fetch a URL with SSRF validation on the initial target and every redirect hop,
 * pinned DNS resolution (preventing DNS rebinding), strict timeout, and bounded response size.
 */
export async function safeFetch(rawUrl, options = {}, lookupFn = dns.lookup) {
  let currentUrl = rawUrl;
  let redirects = 0;

  while (redirects <= MAX_REDIRECTS) {
    const parsed = await validateSafeUrl(currentUrl, lookupFn);

    const response =
      globalThis.fetch !== NATIVE_FETCH
        ? await globalThis.fetch(currentUrl, {
            ...options,
            redirect: 'manual',
            signal: options.signal || AbortSignal.timeout(5000),
          })
        : await pinnedRequest(parsed, options);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers?.get?.('location');
      if (!location) return response;
      redirects += 1;
      if (redirects > MAX_REDIRECTS) {
        throw new Error('Too many redirects.');
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return response;
  }

  throw new Error('Too many redirects.');
}

/**
 * Read response JSON safely with a strict byte-size limit.
 */
export async function readBoundedJson(response, maxBytes = MAX_BODY_BYTES) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    if (typeof response.json === 'function') {
      return response.json().catch(() => null);
    }
    return null;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Response body exceeded size limit.');
    }
    chunks.push(value);
  }

  const text = Buffer.concat(chunks).toString('utf8');
  return JSON.parse(text);
}
