(function () {
  'use strict';
  var STORE_KEY = 'xf_deposits_v1';
  var TTL_SECONDS = 600;
  var NETWORK_LABELS = { ln: 'Lightning', chain: 'On-Chain', cash: 'CashApp', speed: 'Speed Wallet' };
  function randHex(len) {
    var out = '';
    var chars = '0123456789abcdef';
    for (var i = 0; i < len; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }
  function uuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return randHex(8) + '-' + randHex(4) + '-4' + randHex(3) + '-a' + randHex(3) + '-' + randHex(12);
  }
  function loadAll() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }
  function saveAll(list) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (_e) { /* ignore */ }
  }
  function saveDeposit(dep) {
    var list = loadAll();
    var idx = list.findIndex(function (item) { return item.id === dep.id; });
    if (idx >= 0) list[idx] = dep;
    else list.unshift(dep);
    saveAll(list);
    return dep;
  }
  function findDeposit(id) {
    return loadAll().find(function (item) { return item.id === id; }) || null;
  }
  function createDeposit(username, network) {
    var now = new Date();
    var expires = new Date(now.getTime() + TTL_SECONDS * 1000);
    var dep = {
      id: uuid(),
      username: username,
      network: network || 'ln',
      networkLabel: NETWORK_LABELS[network || 'ln'],
      currency: 'BTC',
      status: 'pending',
      amountBtc: null,
      speedReference: 'spd_' + randHex(10),
      lightningInvoice: 'demo-lightning-' + randHex(24),
      onchainAddress: 'demo-bitcoin-' + randHex(24),
      expiresAt: expires.toISOString(),
      paidAt: null,
      credited: false,
      creditedAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      events: [
        { id: uuid(), type: 'checkout.created', createdAt: now.toISOString(), payload: { network: network || 'ln' } },
      ],
    };
    return saveDeposit(dep);
  }
  function mutateDeposit(id, fn) {
    var dep = findDeposit(id);
    if (!dep) return null;
    fn(dep);
    dep.updatedAt = new Date().toISOString();
    dep.networkLabel = NETWORK_LABELS[dep.network] || dep.network;
    return saveDeposit(dep);
  }
  function expireIfDue(dep) {
    if (!dep || dep.status !== 'pending') return dep;
    if (Date.parse(dep.expiresAt) <= Date.now()) {
      return mutateDeposit(dep.id, function (d) {
        d.status = 'failed';
        d.failureReason = 'expired';
        d.events.push({ id: uuid(), type: 'checkout.expired', createdAt: new Date().toISOString(), payload: {} });
      });
    }
    return dep;
  }

  /** Generates a deterministic QR-style SVG locally with no backend call. */
  function makeQrSvg(seed) {
    var n = 29;
    var hash = 2166136261;
    for (var i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    function nextBit() {
      hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
      return (hash >>> 31) & 1;
    }
    function inFinder(r, c) {
      var top = r < 7;
      var left = c < 7;
      var right = c >= n - 7;
      var bottom = r >= n - 7;
      if ((top && left) || (top && right) || (bottom && left)) {
        var lr = top ? r : r - (n - 7);
        var lc = left ? c : c - (n - 7);
        return (lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4)) ? 1 : 0;
      }
      if ((r === 7 && (left || right || c === 7 || c === n - 8)) ||
          (c === 7 && (top || bottom || r === n - 8)) ||
          (r === n - 8 && (left || c === 7)) ||
          (c === n - 8 && top)) {
        return 0;
      }
      return -1;
    }
    var rects = [];
    for (var r = 0; r < n; r += 1) {
      for (var c = 0; c < n; c += 1) {
        var f = inFinder(r, c);
        var bit = f >= 0 ? f : nextBit();
        if (bit) rects.push('<rect x="' + (c + 2) + '" y="' + (r + 2) + '" width="1" height="1"/>');
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (n + 4) + ' ' + (n + 4) +
      '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">' +
      rects.join('') + '</g></svg>';
  }


  function fail(status, message) {
    var error = new Error(message);
    error.status = status;
    throw error;
  }

  function present(dep) {
    return {
      ...dep,
      serverTime: new Date().toISOString(),
      qr: { lightning: makeQrSvg(dep.id + ':ln'), onchain: makeQrSvg(dep.id + ':chain') },
    };
  }

  window.XF_DEMO_API = async function (path, options) {
    var method = options.method || 'GET';
    var body = options.body || {};
    if (path === '/api/config' && method === 'GET') {
      return { devSimulate: true, serverTime: new Date().toISOString() };
    }
    if (path === '/api/deposits' && method === 'POST') {
      return present(createDeposit(body.username, body.network));
    }
    var paymentStatus = /^\/api\/payments\/([a-f0-9-]{36})\/status$/.exec(path);
    if (paymentStatus && method === 'GET') {
      var payment = expireIfDue(findDeposit(paymentStatus[1]));
      if (!payment) fail(404, 'Deposit not found');
      return { status: payment.status === 'expired' ? 'failed' : payment.status };
    }
    var match = /^\/api\/deposits\/([a-f0-9-]{36})(?:\/(network|username))?$/.exec(path);
    var simulation = /^\/api\/dev\/deposits\/([a-f0-9-]{36})\/simulate$/.exec(path);
    if (!match && !simulation) fail(404, 'Demo route unavailable');
    var dep = expireIfDue(findDeposit((match || simulation)[1]));
    if (!dep) fail(404, 'Deposit not found');
    var field = match && match[2];
    if (match && !field && method === 'GET') return present(dep);
    if (dep.status !== 'pending') fail(409, 'Deposit session is closed');
    if (field && method === 'PATCH') {
      return present(mutateDeposit(dep.id, function (deposit) {
        deposit[field] = body[field];
        deposit.events.push({
          id: uuid(),
          type: 'checkout.' + field + '_changed',
          createdAt: new Date().toISOString(),
          payload: { [field]: body[field] },
        });
      }));
    }
    if (simulation && method === 'POST' && ['paid', 'failed'].includes(body.result)) {
      return present(mutateDeposit(dep.id, function (deposit) {
        var time = new Date().toISOString();
        deposit.status = body.result;
        if (body.result === 'paid') {
          deposit.amountBtc = '0.00100000';
          deposit.paidAt = time;
        }
        deposit.events.push({
          id: uuid(),
          type: body.result === 'paid' ? 'payment.confirmed' : 'payment.failed',
          createdAt: time,
          payload: {},
        });
      }));
    }
    fail(404, 'Demo route unavailable');
  };
})();
