// Old webOS TVs have a root store older than the current Let's Encrypt roots, so the WebView
// aborts the handshake and the page only sees a TypeError, like a real network failure. On webOS
// a network error against an https server is retried through the bundled Luna service, which
// carries its own CA bundle.

import {untrack} from 'solid-js';
import {fetchWithTimeout} from '../utils/fetchTimeout';
import {classifyError, INSECURE_CERT, DNS_OR_NETWORK} from '../utils/connectionErrors';
import {traceRequest} from '../utils/networkLogSink';
import {isWebOS} from '../platform';
import * as settings from '../state/settings.js';

const SERVICE_URI = 'luna://org.moonfin.webos.service/fetch';

// Origins where the native path failed and the proxy worked, for the rest of the session.
const proxyHosts = new Set();

const originOf = (url) => {
	const m = /^(https?:\/\/[^/]+)/i.exec(url || '');
	return m ? m[1].toLowerCase() : url;
};

const isHttps = (url) => /^https:\/\//i.test(url || '');

// A subset of the Fetch Response API, enough for jellyfinApi's request().
const makeResponse = ({status, body, headers}) => {
	const text = body == null ? '' : body;
	return {
		ok: status >= 200 && status < 300,
		status,
		statusText: '',
		headers: {
			get: (name) => (headers ? headers[String(name).toLowerCase()] : undefined) || null,
			forEach: (fn) => Object.keys(headers || {}).forEach((name) => fn(headers[name], name))
		},
		text: () => Promise.resolve(text),
		json: () => Promise.resolve(text ? JSON.parse(text) : null)
	};
};

// Plex and Emby account calls carry a password or token, so the setting never reaches them.
const ACCOUNT_SERVICE = /[/.](plex\.tv|emby\.media)(:\d+)?$/;
// Read untracked, so an effect that starts a request doesn't run again on every settings change.
const allowInsecureFor = (url) => !!untrack(() => settings.get('allowInsecureCerts')) && !ACCOUNT_SERVICE.test(originOf(url));

// Sends the request through the webOS Luna service, outside the WebView's TLS stack. It
// resolves with a Response-like object, or rejects with a connectionType of INSECURE_CERT
// for a certificate rejection or DNS_OR_NETWORK for anything else.
const sendViaProxy = (url, options, timeoutMs, allowInsecure) => new Promise((resolve, reject) => {
	const Bridge = typeof window !== 'undefined' && window.PalmServiceBridge;
	if (!Bridge) {
		reject(new Error('PalmServiceBridge unavailable'));
		return;
	}

	let settled = false;
	let timer = null;
	const bridge = new Bridge();
	const cleanup = () => {
		if (timer) clearTimeout(timer);
		try { bridge.cancel(); } catch (e) { /* bridge already closed */ }
	};
	timer = setTimeout(() => {
		if (settled) return;
		settled = true;
		cleanup();
		const err = new Error('Proxy request timed out');
		err.connectionType = DNS_OR_NETWORK;
		reject(err);
	}, (timeoutMs || 15000) + 2000);

	bridge.onservicecallback = (msg) => {
		if (settled) return;
		settled = true;
		cleanup();
		let res;
		try {
			res = JSON.parse(msg);
		} catch (e) {
			const parseErr = new Error('Malformed proxy response');
			parseErr.connectionType = DNS_OR_NETWORK;
			reject(parseErr);
			return;
		}
		if (res.returnValue) {
			resolve(makeResponse(res));
			return;
		}
		const failErr = new Error(res.errorText || 'Proxy request failed');
		failErr.connectionType = res.errorClass === 'cert' ? INSECURE_CERT : DNS_OR_NETWORK;
		reject(failErr);
	};

	bridge.call(SERVICE_URI, JSON.stringify({
		url,
		method: options.method || 'GET',
		headers: options.headers || {},
		body: options.body,
		timeoutMs: timeoutMs || 30000,
		insecure: !!allowInsecure
	}));
});

// The proxy goes through the Luna bridge rather than fetch, so it needs its own trace or
// the path that exists precisely because these TVs have connection trouble stays invisible.
const proxyRequest = (url, options, timeoutMs, allowInsecure) => traceRequest(
	`${options.method || 'GET'} (proxy)`,
	url,
	() => sendViaProxy(url, options, timeoutMs, allowInsecure)
);

// fetchWithTimeout with the webOS proxy fallback. It answers with a fetch Response or a
// Response-like object.
export const platformFetch = async (url, options = {}, timeoutMs) => {
	const webos = isWebOS();
	const origin = originOf(url);
	const canProxy = webos && isHttps(url) && typeof window !== 'undefined' && window.PalmServiceBridge;

	// A host known to fail natively goes straight to the proxy, which saves a doomed fetch
	// and its timeout on every request.
	if (canProxy && proxyHosts.has(origin)) {
		return proxyRequest(url, options, timeoutMs, allowInsecureFor(url));
	}

	try {
		return await fetchWithTimeout(url, options, timeoutMs);
	} catch (err) {
		// Only a network-class failure (a TypeError) can be a certificate rejection.
		// Timeouts and aborts are rethrown as they are.
		if (classifyError(err) !== DNS_OR_NETWORK) {
			throw err;
		}
		if (!canProxy) {
			throw err;
		}
		// A host the proxy reaches skips the native attempt from then on. A certificate
		// rejection from the proxy carries INSECURE_CERT, so the UI shows the certificate
		// guidance instead of a generic can't reach.
		const res = await proxyRequest(url, options, timeoutMs, allowInsecureFor(url));
		proxyHosts.add(origin);
		return res;
	}
};

export const originFreeFetch = (url, options = {}, timeoutMs) => {
	const canProxy = isWebOS() && isHttps(url) && typeof window !== 'undefined' && window.PalmServiceBridge;
	return canProxy ? proxyRequest(url, options, timeoutMs, false) : fetch(url, options);
};

export const corsFreeFetch = platformFetch;
