(function () {
  // Empty when the API is served from the same origin. Set window.XF_API_BASE in config.js to use another host.
  var API_BASE = window.XF_API_BASE || '';
  var SPEED_WEB_URL = $('speed-web-wallet').href;
  var android = /Android/i.test(navigator.userAgent);
  var appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // Use Speed's app-link host and path so Android can resolve the HTTPS intent.
  var SPEED_APP_LINK = 'https://links.speed.app/referral';
  var speedWalletUrl = android
    ? SPEED_APP_LINK.replace('https:', 'intent:') +
      '#Intent;scheme=https;package=com.app.speedwallet;S.browser_fallback_url=' +
      encodeURIComponent(SPEED_WEB_URL) + ';end;'
    : (appleMobile ? SPEED_APP_LINK : SPEED_WEB_URL);
  var USERNAME = /^[A-Za-z0-9_]{3,30}$/;
  var state = { config: null, deposit: null, clockOffset: 0, tick: null, poll: null, pollVersion: 0, checking: false };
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
  function api(path, options) {
    return window.XF_DEMO_API(path, options || {});
  }
  function noteServerTime(iso) {
    if (!iso) return;
    state.clockOffset = new Date(iso).getTime() - Date.now();
  }
  function serverNow() { return Date.now() + (state.clockOffset || 0); }
  function remember(id) {
    sessionStorage.setItem('xf_deposit_id', id);
    try { localStorage.setItem('xf_last_checkout', id); } catch (_) { /* storage may be disabled */ }
    history.replaceState(null, '', '#d=' + id);
  }
  function forget() {
    var id = idFromLocation();
    sessionStorage.removeItem('xf_deposit_id');
    try {
      if (localStorage.getItem('xf_last_checkout') === id) localStorage.removeItem('xf_last_checkout');
    } catch (_) { /* storage may be disabled */ }
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }
  function idFromLocation() {
    var match = location.hash.match(/d=([0-9a-fA-F-]{36})/);
    if (match) return match[1];
    var current = sessionStorage.getItem('xf_deposit_id');
    if (current) return current;
    try { return localStorage.getItem('xf_last_checkout'); } catch (_) { return null; }
  }
  function stopTimers() {
    clearInterval(state.tick);
    clearInterval(state.poll);
    state.tick = null;
    state.poll = null;
  }
  function stopLive() {
    stopTimers();
    state.pollVersion++;
    state.checking = false;
  }
  function fmt(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  function displayBtc(amount) {
    if (!amount) return '—';
    return String(amount).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') + ' BTC';
  }
  function kv(rows) {
    return rows.map(function (row) {
      return '<div><span>' + esc(row[0]) + '</span><span>' + esc(row[1]) + '</span></div>';
    }).join('');
  }
  function applyLinks() {
    var cfg = state.config || {};
    document.querySelectorAll('.js-support').forEach(function (link) {
      if (cfg.supportUrl) link.href = cfg.supportUrl;
    });
    document.querySelectorAll('.js-speed').forEach(function (link) {
      if (cfg.speedUrl) link.href = cfg.speedUrl;
    });
    $('demo').hidden = !(cfg && cfg.devSimulate);
  }
  function copyText(value) {
    if (!value) return;
    var done = function () { toast('Address copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(done).catch(function () { fallbackCopy(value); done(); });
      return;
    }
    fallbackCopy(value);
    done();
  }
  function fallbackCopy(value) {
    var area = document.createElement('textarea');
    area.value = value;
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); } catch (err) { /* ignore */ }
    area.remove();
  }
  function currentAddress() {
    var dep = state.deposit;
    if (!dep) return '';
    return dep.network === 'chain' ? dep.onchainAddress : dep.lightningInvoice;
  }
  function renderTimer() {
    var dep = state.deposit;
    if (!dep) return 0;
    var left = Math.max(0, Math.ceil((new Date(dep.expiresAt).getTime() - serverNow()) / 1000));
    $('timer').textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
    return left;
  }
  function renderWalletGuide(dep) {
    var speed = dep.network === 'speed';
    var name = speed ? 'Speed Wallet' : 'Cash App';
    var cashAppUrl = (dep.wallets && dep.wallets.cashApp) || (state.config && state.config.cashAppUrl);
    var open = $('open-guided-wallet');
    open.href = speed ? speedWalletUrl : (cashAppUrl || 'https://cash.app/');
    open.target = speed && (android || appleMobile) ? '_self' : '_blank';
    $('speed-web-wallet').hidden = !speed || (!android && !appleMobile);
    open.classList.toggle('is-speed', speed);
    var icon = document.querySelector('#networks [data-n="' + dep.network + '"] img');
    $('guided-wallet-icon').src = icon.src;
    document.querySelectorAll('#v-wallet-guide [data-wallet-name]').forEach(function (label) {
      label.textContent = name;
    });
    $('cash-video').hidden = speed;
    $('cash-steps').hidden = speed;
    $('speed-video').hidden = !speed;
    $('speed-steps').hidden = !speed;
  }
  function renderPayment() {
    var dep = state.deposit;
    var hosted = !!dep.checkoutUrl;
    var walletAvailable = !!(dep.lightningInvoice || dep.onchainAddress);
    var availability = {
      ln: !!dep.lightningInvoice,
      chain: !!dep.onchainAddress,
      cash: walletAvailable,
      speed: walletAvailable
    };
    $('pu').textContent = dep.username;
    document.querySelectorAll('#networks [data-n]').forEach(function (button) {
      var network = button.getAttribute('data-n');
      var selected = network === dep.network;
      button.classList.toggle('sel', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = !availability[network];
    });
    var notice = $('network-notice');
    var unavailable = [];
    if (!availability.ln) unavailable.push('Lightning');
    if (!availability.chain) unavailable.push('On-Chain');
    notice.hidden = hosted || unavailable.length === 0;
    notice.textContent = unavailable.length ? unavailable.join(', ') + ' unavailable for this session.' : '';
    $('copy-ln').hidden = !availability.ln;
    $('copy-chain').hidden = !availability.chain;
    $('chain-hint').hidden = !availability.ln || !availability.chain;
    $('v-hosted').hidden = !hosted;
    document.querySelectorAll('.js-direct').forEach(function (el) { el.hidden = hosted; });
    var guided = dep.network === 'cash' || dep.network === 'speed';
    var methodAvailable = !hosted && availability[dep.network];
    $('v-wallet-guide').hidden = !methodAvailable || !guided;
    $('v-qr').hidden = !methodAvailable || guided;
    if (methodAvailable && guided) renderWalletGuide(dep);
    if (methodAvailable && !guided) {
      var chain = dep.network === 'chain';
      var value = currentAddress();
      var svg = dep.qr ? (chain ? dep.qr.onchain : dep.qr.lightning) : '';
      if (state.renderedQr !== svg) {
        $('qrhost').innerHTML = svg || '';
        state.renderedQr = svg;
      }
      $('payment-qr').hidden = !svg;
      $('addrlabel').textContent = value;
      $('open-wallet').disabled = !(dep.wallets && (chain ? dep.wallets.onchain : dep.wallets.lightning));
    }
    renderTimer();
  }
  function showResult(dep) {
    stopLive();
    var rows = [['Username', dep.username], ['Order reference', dep.id], ['Reference', dep.speedReference || '—'], ['Time', fmt(dep.paidAt || dep.updatedAt)]];
    var screen = dep.status === 'paid' ? 's4' : 's5';
    if (dep.status === 'paid') {
      $('kv4').innerHTML = kv([['Amount', displayBtc(dep.amountBtc)]].concat(rows));
    } else {
      var expired = dep.status === 'expired' || dep.failureReason === 'expired';
      $('failure-reason').textContent = expired ? 'The payment session expired.' :
        (dep.failureReason === 'cancelled' ? 'The payment was cancelled.' : "We couldn't confirm your payment.");
      $('kv5').innerHTML = kv(rows);
    }
    if (!$(screen).classList.contains('active')) show(screen);
  }
  function applyDeposit(dep) {
    noteServerTime(dep.serverTime);
    state.deposit = dep;
    if (dep.status === 'pending') {
      if (!$('s3').classList.contains('active')) show('s3');
      renderPayment();
      return;
    }
    showResult(dep);
  }
  function refresh() {
    if (!state.deposit || state.checking) return;
    var id = state.deposit.id;
    var version = state.pollVersion;
    state.checking = true;
    var options = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? { signal: AbortSignal.timeout(8000) } : {};
    api('/api/payments/' + id + '/status', options).then(function (result) {
      if (version !== state.pollVersion || result.status === 'pending') return null;
      return api('/api/deposits/' + id, options);
    }).catch(function (err) {
      // Existing deposits may predate the checkout cookie. Resolve them once without polling.
      if (err.status === 401 && version === state.pollVersion) {
        clearInterval(state.poll);
        state.poll = null;
        return api('/api/deposits/' + id, options);
      }
      throw err;
    }).then(function (dep) {
      if (dep && version === state.pollVersion) applyDeposit(dep);
    }).catch(function () {}).finally(function () {
      if (version === state.pollVersion) state.checking = false;
    });
  }
  function startLive() {
    stopLive();
    if (document.hidden) return;
    state.poll = setInterval(refresh, 4000);
    state.tick = setInterval(function () {
      if (renderTimer() === 0 && !state.checking) {
        stopTimers();
        refresh();
      }
    }, 250);
    refresh();
  }
  function startDeposit(dep) {
    remember(dep.id);
    if (dep.checkoutUrl) { window.location.href = dep.checkoutUrl; return; }
    openPayment(dep);
  }
  function openPayment(dep) {
    $('editbox').hidden = true;
    applyDeposit(dep);
    if (dep.status === 'pending') startLive();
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

  document.querySelectorAll('[data-start-deposit]').forEach(function (button) {
    button.addEventListener('click', function () {
      show('s2');
      if (window.matchMedia('(min-width: 860px)').matches) $('uname').focus();
    });
  });
  $('uname').addEventListener('input', valUser);
  $('sub').addEventListener('click', function () {
    var username = $('uname').value.trim();
    if (usernameError(username)) return;
    var button = $('sub');
    button.disabled = true;
    button.textContent = 'Creating…';
    api('/api/deposits', { method: 'POST', body: { username: username, network: 'ln' } })
      .then(startDeposit)
      .catch(function (err) {
        // err.status is set only for JSON error responses from the API; anything else means it could not be reached.
        $('uerr').textContent = err.status ? err.message : 'Could not reach the server. Please try again.';
      })
      .finally(function () {
        button.textContent = 'Submit & Get QR  ›';
        button.disabled = !!usernameError($('uname').value.trim());
      });
  });
  document.querySelectorAll('#networks [data-n]').forEach(function (button) {
    button.addEventListener('click', function () {
      var network = button.getAttribute('data-n');
      if (!state.deposit || state.deposit.network === network) return;
      api('/api/deposits/' + state.deposit.id + '/network', { method: 'PATCH', body: { network: network } })
        .then(applyDeposit)
        .catch(function (err) { toast(err.message); });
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
    api('/api/deposits/' + state.deposit.id + '/username', { method: 'PATCH', body: { username: username } })
      .then(function (dep) {
        applyDeposit(dep);
        $('editbox').hidden = true;
        $('uname').value = dep.username;
        toast('Username updated');
      })
      .catch(function (err) { toast(err.message); });
  });
  $('copy-address').addEventListener('click', function () { copyText(currentAddress()); });
  $('addrtxt').addEventListener('click', function () { copyText(currentAddress()); });
  $('copy-ln').addEventListener('click', function () { copyText(state.deposit.lightningInvoice); });
  $('copy-chain').addEventListener('click', function () { copyText(state.deposit.onchainAddress); });
  $('open-wallet').addEventListener('click', function () {
    var wallets = state.deposit && state.deposit.wallets;
    if (!wallets) return;
    var url = state.deposit.network === 'chain' ? wallets.onchain : wallets.lightning;
    if (url) window.location.href = url;
  });
  $('open-checkout').addEventListener('click', function () {
    if (state.deposit && state.deposit.checkoutUrl) window.location.href = state.deposit.checkoutUrl;
  });
  function backHome() { forget(); stopLive(); state.deposit = null; show('s1'); }
  $('home').addEventListener('click', backHome);
  $('failure-back').addEventListener('click', backHome);
  $('restart').addEventListener('click', function () {
    var username = state.deposit ? state.deposit.username : '';
    forget();
    stopLive();
    $('uname').value = username;
    valUser();
    show('s2');
  });
  $('retry').addEventListener('click', function () {
    var username = state.deposit.username;
    var button = $('retry');
    button.disabled = true;
    api('/api/deposits', { method: 'POST', body: { username: username, network: 'ln' } })
      .then(startDeposit)
      .catch(function (err) { toast(err.message); })
      .finally(function () { button.disabled = false; });
  });
  $('sim-paid').addEventListener('click', function () { simulate('paid'); });
  $('sim-failed').addEventListener('click', function () { simulate('failed'); });
  function simulate(result) {
    if (!state.deposit) return;
    api('/api/dev/deposits/' + state.deposit.id + '/simulate', { method: 'POST', body: { result: result } })
      .then(applyDeposit)
      .catch(function (err) { toast(err.message); });
  }
  bindVideo('cash-video');
  bindVideo('speed-video');
  window.addEventListener('hashchange', boot);
  window.addEventListener('pagehide', stopLive);
  window.addEventListener('pageshow', function (event) { if (event.persisted) boot(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopLive();
    else if (idFromLocation() && (state.deposit || $('s1').classList.contains('active'))) boot();
  });

  function boot() {
    stopLive();
    var version = state.pollVersion;
    var id = idFromLocation();
    if (!id) { show('s1'); return; }
    api('/api/deposits/' + id).then(function (dep) {
      if (version !== state.pollVersion) return;
      remember(dep.id);
      openPayment(dep);
    }).catch(function (err) {
      if (version !== state.pollVersion || err.status !== 404) return;
      backHome();
    });
  }

  api('/api/config').then(function (cfg) {
    state.config = cfg;
    noteServerTime(cfg.serverTime);
    applyLinks();
  }).catch(function () { applyLinks(); }).finally(boot);
})();
