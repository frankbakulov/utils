/* @ts-self-types="./mod.d.ts" */
import * as util from 'node:util';
import { escape, unescape } from '@std/html';
import { existsSync } from '@std/fs/exists';

export function alertTelegram(config, data, retry = true) {
	var text = typeof data === 'string' ? data : JSON.stringify(util.inspect(
		data instanceof Error ? (data.stack || data.message) : data, false, 999)),
		maxlength = 3500; // telegram limit is 4096

	if (text.length > maxlength) {
		text = escape(removeHTML(text).slice(0, maxlength));
	}

	return fetch(config.telegram_bot, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			link_preview_options: { is_disabled: true },
			chat_id: config.telegram_alert_chat_id,
			parse_mode: config.parse_mode || 'HTML',
			text: (config.host ? config.host + ' - ' : '')
				+ text.replaceAll('&', '&amp;')
					.replaceAll('<', '&lt;')
					.replaceAll('>', '&gt'),
		})
	}).then(r => {
		return r.ok ? r : r.text().then(result => {
			throw new Error(`alertTelegram error sending text:
${text}

${JSON.stringify({ status: r.status, statusText: r.statusText, url: r.url, result }, null, '\t')}`);
		});
	});
}

export function removeHTML(s) {
	if (s === 0) return s;
	if (!s) return '';

	s = String(s);

	s = s.replace(/(<br\s*\/?>)/g, '\n')
		.replace(/(<\/(li|p)\s*>)/g, '$1\n')
		.replace(/<([a-zA-Z][^>]*|\/?[a-zA-Z]+[^>]*)>/g, '');

	return unescape(s);
}

export function argsToObject(args, stringFields = []) {
	var query = {}, params = {};
	args.forEach(a => {
		var k = a.split('=');
		params[k[0]] = k[1] ?? '';
	});

	addQuery(query, params, stringFields);
	return query;
}

export function addQuery(query, params, stringFields = []) {
	stringFields.push('password', 'passwordMatch');

	params.keys ||= function () {
		return Object.keys(this);
	};
	params.get ||= function (key) {
		return this[key];
	};
	params.getAll ||= function (key) {
		return [this[key]];
	};

	[...params.keys()].forEach((key) => {
		var value;

		if (key.endsWith('[]')) {
			value = params.getAll(key);
			key = key.slice(0, -2);
			if (!stringFields.includes(key) && value.every(v => !isNaN(v) && v !== '')) {
				value = value.map(v => +v);
			}
		} else {
			value = params.get(key);

			// removing polyfills
			if (typeof value === 'function') return;

			if (!stringFields.includes(key) && !Array.isArray(value) && !isObject(value) && !isNaN(value) && value !== '') {
				value = +value;
			}
		}

		let x = key.match(/^(\w+)\[(\w+)\]$/);
		if (x) {
			key = x[1];
			value = { ...(query[key] || {}), [x[2]]: value };
		}

		query[key] = value;
	});
}

export function ucfirst(s) {
	if (!s) return s;
	const str = [...String(s)];
	return str.slice(0, 1).join('').toUpperCase() + str.slice(1).join('');
}

export function randomString(length = 4, options = { case: 'lower', numbers: false, symbols: '' }) {
	options.case ||= 'lower';

	var chars = '',
		result = '';

	if (options.case === 'upper' || options.case === 'all') {
		chars += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
	}
	if (options.case === 'lower' || options.case === 'all') {
		chars += 'abcdefghijklmnopqrstuvwxyz';
	}
	if (options.numbers) {
		chars += '0123456789';
	}
	if (options.symbols) {
		chars += options.symbols;
	}

	for (let i = 0; i < length; i++) {
		result += chars.charAt(Math.floor(Math.random() * chars.length));
	}

	return result;
}

export function POSTjson(body, url, headers = {}, timeout = 10000) {
	body = JSON.stringify(body);
	return fetch(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
			...headers,
		},
		body,
		signal: timeout ? AbortSignal.timeout(timeout) : null,
	}).then(r => {
		if (!r.ok) {
			throw new Error(`${url}: ${r.status}, body: ${body}`);
		}

		return r.text().then(jsonParse);
	}).catch(e => {
		throw new Error(`${e.message}, ${JSON.stringify({ url, body, headers, timeout })}`);
	});
}

export function jsonParse(str, defaultValue = {}) {
	var result = defaultValue;
	if (typeof str === 'object') {
		result = str;
	} else {
		try {
			result = JSON.parse(str);
		} catch { };
	}

	return result;
}

export function eq(v1, v2) {
	if (v1 == v2 || !is(v1) && !is(v2)) return true;

	if (typeof v1 !== typeof v2) return false;

	if (Array.isArray(v1)) {
		return v1.length === v2.length && v1.every((v, i) => eq(v, v2[i]));
	}

	if (isObject(v1)) {
		if (Object.keys(v1).length !== Object.keys(v2).length) return false;
		return Object.keys(v1).every(k1 => eq(v1[k1], v2[k1]));
	}

	return false;
}

/**
* @description get keys with values that are different
*/
export function objectDifferentKeys(o1, o2) {
	var r = [];
	o1 ||= {};
	o2 ||= {};
	for (var [k1, v1] of Object.entries(o1)) {
		v1 === o2[k1] || r.push(k1);
	}
	return r.concat(Object.keys(o2).filter(k2 => o1[k2] === undefined));
}

export function objectUnion(obj, newObj) {
	if (!isObject(newObj)) return;

	for (let [k, v] of Object.entries(newObj)) {
		if (obj[k] === undefined) {
			obj[k] = v;
		} else if (isObject(obj[k]) && isObject(v)) {
			objectUnion(obj[k], v);
		}
	}
}

export function readJsonSync(filename, ingoreNonexisting = false) {
	var res;
	try {
		res = JSON.parse(Deno.readTextFileSync(filename));
	} catch (e) {
		if (e.code === 'ENOENT' && ingoreNonexisting) {
			res = {};
		} else {
			throw e;
		}
	}

	return res;
}

export function writeJsonSync(data, filename, options = { format: false }) {
	var text = JSON.stringify(data, null, options.format ? '\t' : 0);
	filename.endsWith('.json') || (filename += '.json');
	try {
		Deno.writeTextFileSync(filename, text);
	} catch (e) {
		if (e.code === 'ENOENT') {
			Deno.mkdirSync(filename.split('/').slice(0, -1).join('/'), { recursive: true });
			Deno.writeTextFileSync(filename, text);
		} else {
			throw e;
		}
	}
}

export function isDir(p) {
	return existsSync(p) && Deno.statSync(p).isDirectory;
}

export function readDirSync(p) {
	return existsSync(p) ? [...Deno.readDirSync(p)].map((file) => file.name + (file.isDirectory ? '/' : '')) : [];
}

export function isObject(s) {
	return s && Object.getPrototypeOf(s) === Object.prototype;
}

export function is(s) {
	return !s
		|| Array.isArray(s) && !s.length
		|| isObject(s) && !Object.keys(s).length
		? false : true;
}

export function sleep(ms) {
	return new Promise(resolve => setTimeout(resolve, ms));
}

export function resolveObject(obj) {
	var ps = [],
		resolveValues = (obj) => {
			if (Array.isArray(obj)) {
				obj.forEach((value, i) => resolveOne(value, i, obj));
			} else if (obj && typeof obj === 'object') {
				Object.keys(obj).forEach(key => resolveOne(obj[key], key, obj));
			}
		},
		resolveOne = (value, key, obj) => {
			if (value?.then) {
				ps.push(value.then((value) => obj[key] = value));
			} else if (typeof value === 'object') {
				resolveValues(value);
			}
			return value;
		};

	resolveValues(obj);
	return Promise.all(ps).then(() => obj);
}

export function deepAssign(target, ...sources) {
	if (!sources.length) return target;
	const source = sources.shift();

	if (isObject(target) && isObject(source)) {
		for (const key in source) {
			if (Object.prototype.hasOwnProperty.call(source, key)) {
				if (isObject(source[key])) {
					if (!target[key]) Object.assign(target, { [key]: {} });
					deepAssign(target[key], source[key]);
				} else {
					Object.assign(target, { [key]: source[key] });
				}
			}
		}
	}

	return deepAssign(target, ...sources);
}

var ts = {};
export function mt(label = '', reset = false, returnNumber = false) {
	var passed = 0, now = Date.now();

	if (!reset) {
		if (ts[label]) {
			passed = (now - ts[label]) / 1000;
		}
	}

	ts[label] = now;

	return returnNumber ? passed : `${label} ${String(passed).padEnd(5, '0')}`.trim();
}