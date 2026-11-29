(function () {
  // Empty when the API is served from the same origin. Set window.XF_API_BASE in config.js to use another host.
  var API_BASE = window.XF_API_BASE || '';
  var page = 1;
  var pages = 1;
  var current = null;
  var searchTimer = null;

  function $(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function toast(message) {
    var el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(window._t);
    window._t = setTimeout(function () { el.classList.remove('show'); }, 1600);
  }
  function show(id) {
    ['vLogin', 'vList', 'vDetail'].forEach(function (view) {
      $(view).classList.toggle('hide', view !== id);
    });
    window.scrollTo(0, 0);
  }
  function messageOf(data) {
    if (!data) return 'Request failed';
    return Array.isArray(data.message) ? data.message.join(' ') : (data.message || 'Request failed');
  }
  function api(path, options) {
    options = options || {};
    return fetch(API_BASE + path, {
      method: options.method || 'GET',
      credentials: 'same-origin',
      headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = text ? JSON.parse(text) : null;
        if (res.status === 401 && path.indexOf('/api/admin/login') !== 0) {
          show('vLogin');
          var err = new Error('Authentication required');
          err.status = 401;
          throw err;
        }
        if (!res.ok) {
          var err2 = new Error(messageOf(data));
          err2.status = res.status;
          throw err2;
        }
        return data;
      });
    });
  }
  function fmt(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }
  function amount(value) {
    if (!value) return '—';
    return String(value).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  }
  function query(extra) {
    var params = new URLSearchParams();
    if ($('fq').value.trim()) params.set('q', $('fq').value.trim());
    if ($('fst').value) params.set('status', $('fst').value);
    if ($('fnw').value) params.set('network', $('fnw').value);
    params.set('page', String(page));
    params.set('limit', '8');
    if (extra) Object.keys(extra).forEach(function (key) { params.set(key, extra[key]); });
    return params.toString();
  }
  function renderList() {
    return Promise.all([
      api('/api/admin/deposits/stats'),
      api('/api/admin/deposits?' + query()),
    ]).then(function (results) {
      var stats = results[0];
      var list = results[1];
      pages = list.pages;
      if (page > pages) { page = pages; return renderList(); }
      $('stats').innerHTML =
        '<div class="stat"><small>Total deposits</small><div>' + esc(stats.totalDeposits) + '</div></div>' +
        '<div class="stat"><small>Paid</small><div>' + esc(stats.paid) + '</div></div>' +
        '<div class="stat"><small>Pending</small><div>' + esc(stats.pending) + '</div></div>' +
        '<div class="stat"><small>Total received (BTC)</small><div>' + esc(amount(stats.totalBtcReceived)) + '</div></div>';
      $('tb').innerHTML = list.items.length ? list.items.map(function (row) {
        return '<tr class="row" data-id="' + esc(row.id) + '"><td>' + esc(fmt(row.createdAt)) + '</td><td><b>' +
          esc(row.username) + '</b></td><td>' + esc(row.networkLabel) + '</td><td>' + esc(amount(row.amountBtc)) +
          '</td><td><span class="badge b-' + esc(row.status) + '">' + esc(row.status) + '</span></td><td>' +
          (row.credited ? '✔' : '—') + '</td><td>' + esc(row.speedReference || '—') + '</td></tr>';
      }).join('') : '<tr><td class="empty" colspan="7">No deposits found.</td></tr>';
      $('pginfo').textContent = 'Page ' + list.page + ' of ' + list.pages + ' · ' + list.total + ' results';
      $('prev').disabled = list.page <= 1;
      $('next').disabled = list.page >= list.pages;
    }).catch(function (err) {
      if (err.status !== 401) toast(err.message);
    });
  }
  function draw(deposit) {
    current = deposit;
    var rows = [
      ['Deposit ID', deposit.id],
      ['Username', deposit.username],
      ['Status', deposit.status],
      ['Currency', 'BTC'],
      ['Network', deposit.networkLabel],
      ['Amount', deposit.amountBtc ? amount(deposit.amountBtc) + ' BTC' : '—'],
      ['Speed reference', deposit.speedReference || '—'],
      ['Created', fmt(deposit.createdAt)],
      ['Paid at', fmt(deposit.paidAt)],
      ['Credited to game', deposit.credited ? 'Yes' : 'No'],
    ];
    if (deposit.creditedAt) rows.push(['Credited at', fmt(deposit.creditedAt)]);
    $('kv').innerHTML = rows.map(function (row) {
      if (row[0] === 'Status') {
        return '<div><span>Status</span><span><span class="badge b-' + esc(deposit.status) + '">' + esc(deposit.status) + '</span></span></div>';
      }
      return '<div><span>' + esc(row[0]) + '</span><span>' + esc(row[1]) + '</span></div>';
    }).join('');
    $('tl').innerHTML = (deposit.events || []).map(function (event) {
      var ignored = event.payload && event.payload.ignored ? ' (ignored)' : '';
      return '<div><b>' + esc(event.type + ignored) + '</b><small>' + esc(fmt(event.createdAt)) + '</small></div>';
    }).join('') || '<div><b>No events yet</b></div>';
    if (deposit.status === 'paid') {
      $('credit').innerHTML = '<p>Credits are added by your team. This only records that the deposit was credited.</p>' +
        '<button class="btn ' + (deposit.credited ? 'gray' : 'green') + '" id="credit-btn" type="button">' +
        (deposit.credited ? 'Mark as not credited' : 'Mark as credited') + '</button>';
      $('credit-btn').addEventListener('click', function () {
        api('/api/admin/deposits/' + deposit.id + '/credited', {
          method: 'PATCH',
          body: { credited: !deposit.credited },
        }).then(function (next) { draw(next); toast(next.credited ? 'Marked credited' : 'Credit mark removed'); })
          .catch(function (err) { toast(err.message); });
      });
    } else {
      $('credit').innerHTML = '';
    }
  }
  function openDetail(id) {
    api('/api/admin/deposits/' + id).then(function (deposit) {
      draw(deposit);
      show('vDetail');
    }).catch(function (err) { if (err.status !== 401) toast(err.message); });
  }
  function logout() {
    api('/api/admin/logout', { method: 'POST' }).catch(function () {}).finally(function () { show('vLogin'); });
  }

  $('login-form').addEventListener('submit', function (event) {
    event.preventDefault();
    $('err').textContent = '';
    api('/api/admin/login', { method: 'POST', body: { email: $('em').value.trim(), password: $('pw').value } })
      .then(function () {
        $('pw').value = '';
        page = 1;
        show('vList');
        return renderList();
      })
      .catch(function (err) { $('err').textContent = err.message || 'Invalid email or password'; });
  });
  $('logout').addEventListener('click', logout);
  $('logout-2').addEventListener('click', logout);
  $('fq').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { page = 1; renderList(); }, 200);
  });
  $('fst').addEventListener('change', function () { page = 1; renderList(); });
  $('fnw').addEventListener('change', function () { page = 1; renderList(); });
  $('prev').addEventListener('click', function () { if (page > 1) { page -= 1; renderList(); } });
  $('next').addEventListener('click', function () { if (page < pages) { page += 1; renderList(); } });
  $('tb').addEventListener('click', function (event) {
    var row = event.target.closest('tr[data-id]');
    if (row) openDetail(row.getAttribute('data-id'));
  });
  $('back').addEventListener('click', function () { show('vList'); renderList(); });
  $('export').addEventListener('click', function () {
    var params = query();
    params = params.replace(/page=\d+&?/, '').replace(/limit=\d+&?/, '').replace(/&$/, '').replace(/^&/, '');
    fetch(API_BASE + '/api/admin/deposits/export' + (params ? '?' + params : ''), { credentials: 'same-origin' })
      .then(function (res) {
        if (res.status === 401) { show('vLogin'); throw new Error('Authentication required'); }
        if (!res.ok) return res.json().then(function (body) { throw new Error(messageOf(body)); });
        return res.blob();
      })
      .then(function (blob) {
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'deposits.csv';
        link.click();
        URL.revokeObjectURL(link.href);
      })
      .catch(function (err) { toast(err.message); });
  });

  api('/api/admin/me').then(function () { show('vList'); return renderList(); }).catch(function () { show('vLogin'); });
})();
