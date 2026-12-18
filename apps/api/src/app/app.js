// The Accuard approval app. Plain browser JavaScript: no build step, no dependencies.
//
// Everything shown here that came from an agent or a token contract is set with textContent,
// never as HTML. The page's content security policy allows no inline script either.
(function () {
  'use strict';

  var TOKEN_KEY = 'accuard.session';
  var POLL_MS = 5000;

  var state = {
    address: null,
    token: null,
    data: null,
    /** Server clock minus this device's clock, in ms. Countdowns use the server's time. */
    skew: 0,
    busy: false,
    timer: null,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function setStatus(text, isError) {
    var node = $('status');
    node.textContent = text || '';
    node.className = isError ? 'status error' : 'status';
  }

  function short(address) {
    return address.slice(0, 6) + '…' + address.slice(-4);
  }

  function toHex(text) {
    var bytes = new TextEncoder().encode(text);
    var out = '0x';
    for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  }

  function api(method, path, body) {
    var headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (state.token) headers['authorization'] = 'Bearer ' + state.token;
    return fetch(path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
    }).then(function (res) {
      return res
        .json()
        .catch(function () {
          return {};
        })
        .then(function (json) {
          if (!res.ok) {
            var error = new Error(json.error || 'The server said no (HTTP ' + res.status + ').');
            error.status = res.status;
            error.code = json.code;
            throw error;
          }
          return json;
        });
    });
  }

  function walletError(error) {
    // EIP-1193: 4001 is "the user said no".
    if (error && error.code === 4001) return 'You cancelled in the wallet. Nothing was signed.';
    return (error && error.message) || 'The wallet returned an error.';
  }

  function signOut(message) {
    if (state.token) api('DELETE', '/v1/approver/session').catch(function () {});
    state.token = null;
    state.address = null;
    state.data = null;
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage may be blocked; the session then lasts until the tab closes */
    }
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    render();
    setStatus(message || '');
  }

  function signIn() {
    var wallet = window.ethereum;
    if (!wallet) {
      $('no-wallet').hidden = false;
      return;
    }
    if (state.busy) return;
    state.busy = true;
    setStatus('Waiting for your wallet…');
    var address;
    wallet
      .request({ method: 'eth_requestAccounts' })
      .then(function (accounts) {
        address = String(accounts[0] || '').toLowerCase();
        if (!address) throw new Error('The wallet shared no account.');
        return api('POST', '/v1/approver/challenge', { address: address });
      })
      .then(function (challenge) {
        return wallet
          .request({ method: 'personal_sign', params: [toHex(challenge.message), address] })
          .then(function (signature) {
            return api('POST', '/v1/approver/session', {
              message: challenge.message,
              signature: signature,
            });
          });
      })
      .then(function (session) {
        state.token = session.token;
        state.address = session.address;
        try {
          sessionStorage.setItem(
            TOKEN_KEY,
            JSON.stringify({ token: session.token, address: session.address }),
          );
        } catch {
          /* see signOut */
        }
        setStatus('');
        start();
      })
      .catch(function (error) {
        setStatus(error.status ? error.message : walletError(error), true);
      })
      .then(function () {
        state.busy = false;
      });
  }

  function load() {
    if (!state.token) return Promise.resolve();
    return api('GET', '/v1/approver/pending').then(
      function (data) {
        state.data = data;
        state.skew = data.now - Date.now();
        render();
      },
      function (error) {
        if (error.status === 401) return signOut('Your session ended. Sign in again.');
        setStatus('Could not refresh: ' + error.message, true);
      },
    );
  }

  function start() {
    render();
    load();
    if (state.timer) clearInterval(state.timer);
    var ticks = 0;
    state.timer = setInterval(function () {
      ticks += 1;
      tick();
      if (ticks % (POLL_MS / 1000) === 0 && !document.hidden && !state.busy) load();
    }, 1000);
  }

  function answer(agent, entry, approved) {
    var wallet = window.ethereum;
    if (!wallet || state.busy) return;
    state.busy = true;
    render();
    setStatus('Check the details in your wallet, then sign.');
    // The server sends the typed data for "approve"; the answer is the one field that differs.
    var typed = JSON.parse(JSON.stringify(entry.typedData));
    typed.message.approved = approved;
    wallet
      .request({
        method: 'eth_signTypedData_v4',
        params: [state.address, JSON.stringify(typed)],
      })
      .then(function (signature) {
        return api(
          'POST',
          '/v1/approver/decisions/' + encodeURIComponent(agent.agentId) + '/' + entry.seq,
          { approved: approved, signature: signature },
        );
      })
      .then(function (result) {
        if (result.status === 'pending') {
          setStatus(
            'Your approval is recorded: ' + result.approvals + ' of ' + result.threshold + '.',
          );
        } else {
          setStatus('Decision ' + entry.seq + ' was ' + result.status + '.');
        }
      })
      .catch(function (error) {
        setStatus(error.status ? error.message : walletError(error), true);
      })
      .then(function () {
        state.busy = false;
        return load();
      });
  }

  function remaining(entry) {
    return entry.expiresAt - (Date.now() + state.skew);
  }

  function clockText(ms) {
    if (ms <= 0) return 'Expired';
    var s = Math.floor(ms / 1000);
    return 'Expires in ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  /** Update the countdowns once a second without rebuilding the page. */
  function tick() {
    var nodes = document.querySelectorAll('[data-expires]');
    for (var i = 0; i < nodes.length; i++) {
      var ms = Number(nodes[i].getAttribute('data-expires')) - (Date.now() + state.skew);
      nodes[i].textContent = clockText(ms);
      nodes[i].className = ms < 60000 ? 'timer late' : 'timer';
      if (ms <= 0) {
        var approve = nodes[i].closest('.entry').querySelector('button.primary');
        if (approve) approve.disabled = true;
      }
    }
  }

  function list(items) {
    var ul = el('ul');
    for (var i = 0; i < items.length; i++) ul.appendChild(el('li', null, items[i]));
    return ul;
  }

  function story(className, label, lines) {
    var box = el('div', 'story ' + className);
    box.appendChild(el('div', 'label', label));
    if (lines.length === 1) box.appendChild(el('div', null, lines[0]));
    else box.appendChild(list(lines));
    return box;
  }

  function detailRow(dl, name, value) {
    dl.appendChild(el('dt', null, name));
    dl.appendChild(el('dd', null, value));
  }

  function renderEntry(agent, entry) {
    var card = entry.card;
    var box = el('article', 'entry');

    var head = el('div', 'entry-head');
    head.appendChild(el('span', null, 'Agent ' + agent.agentId + ' · decision ' + entry.seq));
    var timer = el('span', 'timer', clockText(remaining(entry)));
    timer.setAttribute('data-expires', String(entry.expiresAt));
    head.appendChild(timer);
    box.appendChild(head);

    if (card) {
      var stories = el('div', 'stories');
      stories.appendChild(story('says', 'Agent says', [card.agentSays]));
      stories.appendChild(story('will', 'Will happen', card.willHappen));
      box.appendChild(stories);
      if (card.warnings && card.warnings.length) {
        var warn = el('div', 'warnings');
        warn.appendChild(el('div', 'label', 'Before you approve'));
        warn.appendChild(list(card.warnings));
        box.appendChild(warn);
      }
    } else {
      box.appendChild(el('p', null, entry.summary));
    }

    if (entry.reasons && entry.reasons.length) {
      var reasons = el('div', 'reasons');
      reasons.appendChild(el('div', 'label', 'Why it was held'));
      reasons.appendChild(
        list(
          entry.reasons.map(function (r) {
            return r.message;
          }),
        ),
      );
      box.appendChild(reasons);
    }

    var details = el('details');
    details.appendChild(el('summary', null, 'Transaction details'));
    var dl = el('dl');
    var intent = entry.intent || {};
    detailRow(dl, 'Chain', String(agent.chainId));
    detailRow(dl, 'From', String(intent.from || ''));
    detailRow(dl, 'To', String(intent.to || ''));
    detailRow(dl, 'Value', String(intent.value || '0') + ' wei');
    var data = String(intent.data || '0x');
    detailRow(
      dl,
      'Data',
      data.length > 202 ? data.slice(0, 202) + '… (' + (data.length - 2) / 2 + ' bytes)' : data,
    );
    detailRow(dl, 'Intent hash', entry.intentHash);
    detailRow(dl, 'Decision hash', entry.decisionHash);
    details.appendChild(dl);
    box.appendChild(details);

    var mine = false;
    var names = [];
    for (var i = 0; i < entry.votes.length; i++) {
      names.push(entry.votes[i].name);
      if (entry.votes[i].address === state.address) mine = true;
    }
    if (agent.threshold > 1) {
      box.appendChild(
        el(
          'div',
          'votes',
          entry.votes.length +
            ' of ' +
            agent.threshold +
            ' approvals' +
            (names.length ? ': ' + names.join(', ') : '') +
            '. One rejection rejects it.',
        ),
      );
    }

    var actions = el('div', 'actions');
    var approve = el('button', 'primary', mine ? 'You approved' : 'Approve');
    approve.type = 'button';
    approve.disabled = state.busy || mine || remaining(entry) <= 0;
    approve.addEventListener('click', function () {
      answer(agent, entry, true);
    });
    var reject = el('button', 'danger', 'Reject');
    reject.type = 'button';
    reject.disabled = state.busy;
    reject.addEventListener('click', function () {
      answer(agent, entry, false);
    });
    actions.appendChild(approve);
    actions.appendChild(reject);
    box.appendChild(actions);
    return box;
  }

  function render() {
    var signedIn = Boolean(state.token);
    $('signin').hidden = signedIn;
    $('queue').hidden = !signedIn;
    $('who').hidden = !signedIn;
    if (!signedIn) return;

    var data = state.data;
    $('who-name').textContent =
      data && data.approver
        ? data.approver.name + ' · ' + short(data.approver.address)
        : short(state.address || '');

    var entries = $('entries');
    var recent = $('recent');
    entries.replaceChildren();
    recent.replaceChildren();
    if (!data) {
      entries.appendChild(el('div', 'empty', 'Loading…'));
      return;
    }
    $('updated').textContent = 'Updated ' + new Date().toLocaleTimeString();

    var count = 0;
    var answers = [];
    for (var a = 0; a < data.agents.length; a++) {
      var agent = data.agents[a];
      for (var e = 0; e < agent.entries.length; e++) {
        entries.appendChild(renderEntry(agent, agent.entries[e]));
        count += 1;
      }
      for (var r = 0; r < agent.recent.length; r++) {
        answers.push({ agent: agent, item: agent.recent[r] });
      }
    }
    if (count === 0) {
      entries.appendChild(
        el('div', 'empty', 'Nothing is waiting. This page checks every few seconds.'),
      );
    }

    answers.sort(function (x, y) {
      return y.item.ts - x.item.ts;
    });
    for (var i = 0; i < Math.min(answers.length, 20); i++) {
      var item = answers[i].item;
      var row = el('div', 'recent');
      var left = el('span');
      left.appendChild(
        el('span', item.status === 'approved' ? 'approved' : 'rejected', item.status),
      );
      left.appendChild(
        document.createTextNode(' · agent ' + answers[i].agent.agentId + ' · decision ' + item.seq),
      );
      row.appendChild(left);
      var by = item.signedBy
        ? 'signed by ' + item.signedBy.join(', ')
        : 'by ' + item.approver + ' (not signed)';
      row.appendChild(el('span', 'muted', by + ' · ' + new Date(item.ts).toLocaleString()));
      recent.appendChild(row);
    }
    if (answers.length === 0) recent.appendChild(el('div', 'muted', 'No answers yet.'));
  }

  $('connect').addEventListener('click', signIn);
  $('sign-out').addEventListener('click', function () {
    signOut('Signed out.');
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.token && !state.busy) load();
  });
  if (window.ethereum && window.ethereum.on) {
    // A session belongs to one address. If the wallet switches account, start over.
    window.ethereum.on('accountsChanged', function (accounts) {
      var next = String((accounts && accounts[0]) || '').toLowerCase();
      if (state.token && next !== state.address)
        signOut('The wallet account changed. Sign in again.');
    });
  }

  try {
    var saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    if (saved && typeof saved.token === 'string' && typeof saved.address === 'string') {
      state.token = saved.token;
      state.address = saved.address;
    }
  } catch {
    /* no saved session */
  }
  if (state.token) start();
  else render();
  if (!window.ethereum) $('no-wallet').hidden = false;
})();
