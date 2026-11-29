(function () {
  var STORE_KEY = 'xf_deposits_v1';
  var TTL_SECONDS = 600;
  var USERNAME = /^[A-Za-z0-9_]{3,30}$/;
  var NETWORK_LABELS = {
    ln: 'Lightning',
    chain: 'On-Chain',
    cash: 'CashApp',
    speed: 'Speed Wallet',
  };
  var LINKS = {
    supportUrl: 'https://www.facebook.com/',
    termsUrl: 'https://example.com/terms',
    privacyUrl: 'https://example.com/privacy',
    speedUrl: 'https://www.speed.app/',
    cashAppUrl: 'https://cash.app/',
  };

  var state = { deposit: null, tick: null };
  var screens = ['s1', 's2', 's3', 's4', 's5', 's6'];

  function $(id) { return document.getElementById(id); }
  function usernameError(value) {
    if (!value) return 'Username is required';
    if (!USERNAME.test(value)) return '3–30 characters: letters, numbers, underscore only';
    return '';
  }
  function toast(message) {
    var el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(window._tt);
    window._tt = setTimeout(function () { el.classList.remove('show'); }, 1600);
  }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function show(id) {
    screens.forEach(function (screen) { $(screen).classList.toggle('active', screen === id); });
    window.scrollTo(0, 0);
  }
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
      lightningInvoice: 'lnbc1' + randHex(48),
      onchainAddress: 'bc1q' + randHex(36),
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
        d.status = 'expired';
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

  function remember(id) {
    try { sessionStorage.setItem('xf_deposit_id', id); } catch (_e) { /* ignore */ }
    if (location.hash !== '#d=' + id) history.replaceState(null, '', '#d=' + id);
  }
  function forget() {
    try { sessionStorage.removeItem('xf_deposit_id'); } catch (_e) { /* ignore */ }
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }
  function savedId() {
    var m = /^#d=([0-9a-f-]{36})$/i.exec(location.hash);
    if (m) return m[1];
    try { return sessionStorage.getItem('xf_deposit_id'); } catch (_e) { return null; }
  }
  function fmtTime(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  function fmtAmount(value) {
    if (!value) return '—';
    return String(value).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') + ' BTC';
  }
  function shorten(value) {
    if (!value) return '';
    return value.length > 30 ? value.slice(0, 30) + '…' : value;
  }
  function copyText(value, label) {
    if (!value) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(function () { toast(label); }, function () { fallbackCopy(value, label); });
      return;
    }
    fallbackCopy(value, label);
  }
  function fallbackCopy(value, label) {
    var input = document.createElement('textarea');
    input.value = value;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    try { document.execCommand('copy'); } catch (_e) { /* ignore */ }
    document.body.removeChild(input);
    toast(label);
  }
  function stopTimer() {
    if (state.tick) { clearInterval(state.tick); state.tick = null; }
  }
  function renderTimer() {
    if (!state.deposit || state.deposit.status !== 'pending') return;
    var leftMs = Date.parse(state.deposit.expiresAt) - Date.now();
    if (leftMs <= 0) {
      $('timer').textContent = '00:00';
      applyDeposit(expireIfDue(state.deposit));
      return;
    }
    var sec = Math.ceil(leftMs / 1000);
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    $('timer').textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function kvRows(rows) {
    return rows.map(function (row) {
      return '<div><span>' + esc(row[0]) + '</span><span>' + esc(row[1]) + '</span></div>';
    }).join('');
  }
  function renderNetwork(dep) {
    document.querySelectorAll('#networks [data-n]').forEach(function (button) {
      button.classList.toggle('sel', button.getAttribute('data-n') === dep.network);
    });
    var isCash = dep.network === 'cash';
    $('v-qr').hidden = isCash;
    $('v-cash').hidden = !isCash;
    $('spvid').hidden = dep.network !== 'speed';
    if (isCash) return;
    var address = dep.network === 'chain' ? dep.onchainAddress : dep.lightningInvoice;
    var qrContent = (dep.network === 'chain' ? 'bitcoin:' : dep.network === 'speed' ? 'speed:' : 'lightning:') + (address || dep.id);
    $('qrhost').innerHTML = makeQrSvg(qrContent);
    $('addrlabel').textContent = shorten(address);
  }
  function renderResult(dep) {
    stopTimer();
    var ref = dep.speedReference || dep.id;
    var when = fmtTime(dep.paidAt || dep.updatedAt);
    if (dep.status === 'paid') {
      $('kv4').innerHTML = kvRows([['Amount', fmtAmount(dep.amountBtc)], ['Username', dep.username], ['Reference', ref], ['Time', when]]);
      show('s4');
    } else if (dep.status === 'failed') {
      $('kv5').innerHTML = kvRows([['Username', dep.username], ['Reference', ref], ['Time', when]]);
      show('s5');
    } else {
      $('kv6').innerHTML = kvRows([['Username', dep.username], ['Reference', ref], ['Time', when]]);
      show('s6');
    }
  }
  function applyDeposit(dep) {
    if (!dep) return;
    dep = expireIfDue(dep);
    state.deposit = dep;
    if (dep.status !== 'pending') {
      renderResult(dep);
      return;
    }
    $('pu').textContent = dep.username;
    $('editbox').hidden = true;
    renderNetwork(dep);
    renderTimer();
  }
  function openPayment(dep) {
    applyDeposit(dep);
    if (!state.deposit || state.deposit.status !== 'pending') return;
    show('s3');
    stopTimer();
    state.tick = setInterval(renderTimer, 1000);
  }
  function valUser() {
    var value = $('uname').value.trim();
    var error = value ? usernameError(value) : '';
    $('sub').disabled = !!usernameError(value);
    $('uerr').textContent = error === 'Username is required' ? '' : error;
  }
  function bindVideo(id) {
    $(id).addEventListener('click', function () {
      var box = $(id);
      if (box.querySelector('video')) return;
      var video = document.createElement('video');
      video.src = box.getAttribute('data-src');
      video.controls = true;
      video.playsInline = true;
      video.autoplay = true;
      box.textContent = '';
      box.appendChild(video);
      video.play().catch(function () { toast('Demo video will play here'); });
    });
  }

  $('deposit-now').addEventListener('click', function () { show('s2'); $('uname').focus(); });

  var gameTiles = document.querySelectorAll('.game-hit');
  gameTiles.forEach(function (tile) {
    tile.addEventListener('click', function (event) {
      var noHover = window.matchMedia && window.matchMedia('(hover: none)').matches;
      if (!noHover || tile.classList.contains('open')) return;
      event.preventDefault();
      gameTiles.forEach(function (other) { other.classList.remove('open'); });
      tile.classList.add('open');
    });
  });
  document.addEventListener('click', function (event) {
    if (event.target.closest('.game-hit')) return;
    gameTiles.forEach(function (tile) { tile.classList.remove('open'); });
  });

  $('uname').addEventListener('input', valUser);
  $('sub').addEventListener('click', function () {
    var username = $('uname').value.trim();
    if (usernameError(username)) return;
    var dep = createDeposit(username, 'ln');
    remember(dep.id);
    openPayment(dep);
  });

  document.querySelectorAll('#networks [data-n]').forEach(function (button) {
    button.addEventListener('click', function () {
      var network = button.getAttribute('data-n');
      if (!state.deposit || state.deposit.network === network || state.deposit.status !== 'pending') return;
      var updated = mutateDeposit(state.deposit.id, function (d) {
        d.network = network;
        d.events.push({ id: uuid(), type: 'checkout.network_changed', createdAt: new Date().toISOString(), payload: { network: network } });
      });
      applyDeposit(updated);
    });
  });

  $('edit-user').addEventListener('click', function () {
    $('editbox').hidden = false;
    $('newu').value = state.deposit ? state.deposit.username : '';
    $('newu').focus();
  });
  $('save-user').addEventListener('click', function () {
    var username = $('newu').value.trim();
    var error = usernameError(username);
    if (error) { toast(error); return; }
    if (!state.deposit || state.deposit.status !== 'pending') return;
    var updated = mutateDeposit(state.deposit.id, function (d) {
      d.username = username;
      d.events.push({ id: uuid(), type: 'checkout.username_changed', createdAt: new Date().toISOString(), payload: { username: username } });
    });
    applyDeposit(updated);
    toast('Username updated');
  });

  function currentAddress() {
    if (!state.deposit) return '';
    return state.deposit.network === 'chain' ? state.deposit.onchainAddress : state.deposit.lightningInvoice;
  }
  $('addrtxt').addEventListener('click', function () { copyText(currentAddress(), 'Address copied'); });
  $('copy-address').addEventListener('click', function () { copyText(currentAddress(), 'Address copied'); });
  $('copy-ln').addEventListener('click', function () { copyText(state.deposit && state.deposit.lightningInvoice, 'Lightning copied'); });
  $('copy-chain').addEventListener('click', function () { copyText(state.deposit && state.deposit.onchainAddress, 'On-Chain copied'); });
  $('open-wallet').addEventListener('click', function () {
    if (!state.deposit) return;
    var uri = state.deposit.network === 'chain'
      ? 'bitcoin:' + state.deposit.onchainAddress
      : 'lightning:' + state.deposit.lightningInvoice;
    location.href = uri;
  });
  $('open-cash').addEventListener('click', function () {
    window.open(LINKS.cashAppUrl, '_blank', 'noopener');
  });

  $('home').addEventListener('click', function () { forget(); stopTimer(); show('s1'); });
  $('restart').addEventListener('click', function () {
    forget();
    stopTimer();
    $('uname').value = '';
    valUser();
    show('s2');
    $('uname').focus();
  });
  $('retry').addEventListener('click', function () {
    var username = state.deposit ? state.deposit.username : '';
    if (!username) { show('s2'); return; }
    var dep = createDeposit(username, 'ln');
    remember(dep.id);
    openPayment(dep);
  });

  function simulate(result) {
    if (!state.deposit || state.deposit.status !== 'pending') return;
    var now = new Date().toISOString();
    var updated = mutateDeposit(state.deposit.id, function (d) {
      d.status = result;
      if (result === 'paid') {
        d.amountBtc = '0.00100000';
        d.paidAt = now;
        d.events.push({ id: uuid(), type: 'payment.confirmed', createdAt: now, payload: { amountBtc: '0.00100000' } });
      } else {
        d.events.push({ id: uuid(), type: 'payment.failed', createdAt: now, payload: {} });
      }
    });
    applyDeposit(updated);
  }
  $('sim-paid').addEventListener('click', function () { simulate('paid'); });
  $('sim-failed').addEventListener('click', function () { simulate('failed'); });
  $('demo').hidden = false;

  bindVideo('cash-video');
  bindVideo('speed-video');

  document.querySelectorAll('.js-support').forEach(function (el) { el.href = LINKS.supportUrl; });
  document.querySelectorAll('.js-speed').forEach(function (el) { el.href = LINKS.speedUrl; });
  document.querySelectorAll('.js-terms').forEach(function (el) { el.href = LINKS.termsUrl; });
  document.querySelectorAll('.js-privacy').forEach(function (el) { el.href = LINKS.privacyUrl; });

  var id = savedId();
  if (!id) { show('s1'); return; }
  var existing = findDeposit(id);
  if (existing) openPayment(existing);
  else { forget(); show('s1'); }
})();
