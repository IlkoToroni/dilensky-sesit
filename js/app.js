(function () {
  'use strict';

  var F = globalThis.SesitFormat;
  var DB = globalThis.SesitDB;
  var entries = [];
  var viewYear = 0;
  var viewMonth = 0;
  var editing = null;
  var entryType = 'expense';
  var saving = false;
  var toastTimer = 0;
  var deferredPrompt = null;
  var confirmResolver = null;

  function $(id) {
    return document.getElementById(id);
  }

  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        var value = props[key];
        if (value == null || value === false) return;
        if (key === 'class') el.className = value;
        else if (key === 'text') el.textContent = String(value);
        else if (key.slice(0, 2) === 'on' && typeof value === 'function') {
          el.addEventListener(key.slice(2).toLowerCase(), value);
        } else {
          el.setAttribute(key, value === true ? '' : String(value));
        }
      });
    }
    for (var i = 2; i < arguments.length; i += 1) appendChild(el, arguments[i]);
    return el;
  }

  function appendChild(el, child) {
    if (child == null || child === false) return;
    if (Array.isArray(child)) {
      child.forEach(function (item) { appendChild(el, item); });
      return;
    }
    el.append(child);
  }

  function uid() {
    if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
    var bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    var hex = Array.from(bytes, function (byte) {
      return byte.toString(16).padStart(2, '0');
    }).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  function toast(message) {
    var el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2800);
  }

  function showFatal(text) {
    $('shell').hidden = true;
    $('actions').hidden = true;
    var boot = $('boot');
    boot.hidden = false;
    boot.textContent = text;
  }

  function countRecords(n) {
    var mod100 = n % 100;
    var mod10 = n % 10;
    var word = 'záznamů';
    if (n === 1) word = 'záznam';
    else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = 'záznamy';
    return n + ' ' + word;
  }

  function recordsAre(n) {
    var mod100 = n % 100;
    var mod10 = n % 10;
    var few = n !== 1 && mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14);
    return (few ? 'jsou ' : 'je ') + countRecords(n);
  }

  function quotaMessage(error) {
    if (error && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
      return 'V zařízení došlo místo. Stáhněte zálohu a smažte staré záznamy.';
    }
    return 'Zápis se nepodařilo uložit. Zkuste to znovu.';
  }

  function usable(entry) {
    return entry
      && (entry.type === 'expense' || entry.type === 'income')
      && typeof entry.amount === 'number'
      && Number.isFinite(entry.amount)
      && typeof entry.id === 'string'
      && typeof entry.createdAt === 'string';
  }

  function monthIndex(year, month) {
    return year * 12 + month;
  }

  function bounds() {
    var now = new Date();
    var max = monthIndex(now.getFullYear(), now.getMonth());
    var min = max - 12 * 20;
    entries.forEach(function (entry) {
      var created = new Date(entry.createdAt);
      if (Number.isNaN(created.getTime())) return;
      var index = monthIndex(created.getFullYear(), created.getMonth());
      if (index < min) min = index;
      if (index > max) max = index;
    });
    return { min: min, max: max };
  }

  function shiftMonth(delta) {
    var limit = bounds();
    var next = monthIndex(viewYear, viewMonth) + delta;
    if (next < limit.min || next > limit.max) return;
    viewYear = Math.floor(next / 12);
    viewMonth = next % 12;
    render();
  }

  function hasEntriesInOtherMonths() {
    return entries.some(function (entry) {
      var created = new Date(entry.createdAt);
      return created.getFullYear() !== viewYear || created.getMonth() !== viewMonth;
    });
  }

  function monthEntries(type) {
    return entries.filter(function (entry) {
      if (entry.type !== type) return false;
      var created = new Date(entry.createdAt);
      return created.getFullYear() === viewYear && created.getMonth() === viewMonth;
    }).sort(F.compareNewest);
  }

  function fillAllTime(sum) {
    var line = $('all-time');
    line.replaceChildren(
      document.createTextNode(
        'Za celou dobu: výdaje ' + F.formatCzk(sum.allExpense)
        + ' · příjmy ' + F.formatCzk(sum.allIncome)
        + ' · zůstatek '
      ),
      h('strong', { class: F.balanceClass(sum.allBalance), text: F.formatBalance(sum.allBalance) })
    );
  }

  function renderCard(entry) {
    var label = (entry.type === 'expense' ? 'výdaj ' : 'příjem ') + F.formatCzk(entry.amount);
    if (entry.note) label += ', ' + entry.note;
    return h('article', { class: 'card card-' + entry.type },
      h('div', { class: 'card-top' },
        h('p', { class: 'amount', text: F.formatCzk(entry.amount) }),
        h('time', { class: 'when', datetime: entry.createdAt, text: F.formatWrittenAt(entry.createdAt) })
      ),
      entry.note
        ? h('p', { class: 'note', text: entry.note })
        : h('p', { class: 'note quiet', text: 'Bez poznámky' }),
      h('div', { class: 'card-actions' },
        h('button', {
          type: 'button',
          class: 'ghost',
          'aria-label': 'Upravit ' + label,
          text: 'Upravit',
          onClick: function () { openEntry(entry.type, entry); },
        }),
        h('button', {
          type: 'button',
          class: 'ghost danger-text',
          'aria-label': 'Smazat ' + label,
          text: 'Smazat',
          onClick: function () { askDelete(entry); },
        })
      )
    );
  }

  function renderList(container, type, items) {
    if (!items.length) {
      var text = type === 'expense'
        ? 'V tomto měsíci zatím žádný výdaj.'
        : 'V tomto měsíci zatím žádný příjem.';
      if (hasEntriesInOtherMonths()) text += ' V jiných měsících něco je.';
      container.replaceChildren(h('p', { class: 'empty', text: text }));
      return;
    }
    container.replaceChildren.apply(container, items.map(renderCard));
  }

  function render() {
    var limit = bounds();
    var index = monthIndex(viewYear, viewMonth);
    $('month-prev').disabled = index <= limit.min;
    $('month-next').disabled = index >= limit.max;
    $('month-label').textContent = F.monthTitle(viewYear, viewMonth);
    var sum = F.summarize(entries, viewYear, viewMonth);
    $('sum-expense').textContent = F.formatCzk(sum.expense);
    $('sum-expense').title = F.formatCzk(sum.expense);
    $('sum-income').textContent = F.formatCzk(sum.income);
    $('sum-income').title = F.formatCzk(sum.income);
    var balance = $('sum-balance');
    balance.textContent = F.formatBalance(sum.balance);
    balance.title = F.formatBalance(sum.balance);
    balance.className = 'sum-v ' + F.balanceClass(sum.balance);
    fillAllTime(sum);
    var expenses = monthEntries('expense');
    var incomes = monthEntries('income');
    $('expense-count').textContent = String(expenses.length);
    $('income-count').textContent = String(incomes.length);
    renderList($('expense-list'), 'expense', expenses);
    renderList($('income-list'), 'income', incomes);
    renderNet();
  }

  function renderNet() {
    $('net').hidden = navigator.onLine;
  }

  function updatePreview() {
    var amount = F.parseAmount($('amount').value);
    $('amount-preview').textContent = amount == null ? '' : 'Zapíše se ' + F.formatCzk(amount);
  }

  function openEntry(type, existing) {
    editing = existing || null;
    entryType = type;
    $('form-error').textContent = '';
    $('amount-preview').textContent = '';
    $('entry-form').reset();
    var title = $('entry-title');
    var noteLabel = $('note-label');
    var note = $('note');
    if (type === 'expense') {
      title.textContent = existing ? 'Upravit výdaj' : 'Nový výdaj';
      noteLabel.textContent = 'Za co to bylo (povinné)';
      note.placeholder = 'např. brzdové destičky, olej, nájem';
    } else {
      title.textContent = existing ? 'Upravit příjem' : 'Nový příjem';
      noteLabel.textContent = 'Poznámka (nemusí být)';
      note.placeholder = 'např. faktura Novák';
    }
    var stamp = $('entry-stamp');
    if (existing) {
      $('amount').value = String(existing.amount).replace('.', ',');
      note.value = existing.note || '';
      stamp.hidden = false;
      stamp.textContent = 'Zapsáno ' + F.formatWrittenAt(existing.createdAt) + '. Čas zápisu se při úpravě nemění.';
      updatePreview();
    } else {
      stamp.hidden = true;
      stamp.textContent = '';
    }
    $('entry-dialog').showModal();
    setTimeout(function () {
      var input = $('amount');
      input.focus();
      if (existing) input.select();
    }, 40);
  }

  function saveEntry(event) {
    event.preventDefault();
    if (saving) return;
    var amount = F.parseAmount($('amount').value);
    var note = $('note').value.trim();
    var error = $('form-error');
    if (amount == null) {
      error.textContent = 'Zadejte částku větší než nula. Desetinná čárka je v pořádku.';
      $('amount').focus();
      return;
    }
    if (entryType === 'expense' && !note) {
      error.textContent = 'U výdaje napište, za co peníze šly.';
      $('note').focus();
      return;
    }
    var wasEdit = Boolean(editing);
    var type = entryType;
    var entry = {
      id: editing ? editing.id : uid(),
      type: type,
      amount: amount,
      note: note,
      createdAt: editing ? editing.createdAt : new Date().toISOString(),
    };
    saving = true;
    $('entry-save').disabled = true;
    DB.put(entry).then(function () {
      var index = entries.findIndex(function (item) { return item.id === entry.id; });
      if (index >= 0) entries[index] = entry;
      else entries.push(entry);
      var written = new Date(entry.createdAt);
      viewYear = written.getFullYear();
      viewMonth = written.getMonth();
      $('entry-dialog').close();
      render();
      toast(wasEdit ? 'Úprava uložena.' : (type === 'expense' ? 'Výdaj uložen.' : 'Příjem uložen.'));
      requestPersist(true);
    }).catch(function (err) {
      error.textContent = quotaMessage(err);
    }).then(function () {
      saving = false;
      $('entry-save').disabled = false;
    });
  }

  function confirmAction(options) {
    $('confirm-title').textContent = options.title;
    $('confirm-body').textContent = options.body;
    $('confirm-ok').textContent = options.ok;
    var dialog = $('confirm-dialog');
    dialog.returnValue = 'cancel';
    dialog.showModal();
    return new Promise(function (resolve) {
      confirmResolver = resolve;
    });
  }

  function finishConfirm(accepted) {
    var resolve = confirmResolver;
    confirmResolver = null;
    var dialog = $('confirm-dialog');
    if (dialog.open) dialog.close();
    if (resolve) resolve(accepted);
  }

  function askDelete(entry) {
    var kind = entry.type === 'expense' ? 'Výdaj' : 'Příjem';
    var body = kind + ' ' + F.formatCzk(entry.amount) + '\n'
      + (entry.note || 'Bez poznámky') + '\n'
      + F.formatWrittenAt(entry.createdAt) + '\n\nSmazání nejde vrátit.';
    confirmAction({ title: 'Smazat tento záznam?', body: body, ok: 'Smazat' }).then(function (ok) {
      if (!ok) return;
      DB.remove(entry.id).then(function () {
        entries = entries.filter(function (item) { return item.id !== entry.id; });
        render();
        toast('Záznam smazán.');
      }).catch(function () {
        toast('Záznam se nepodařilo smazat.');
      });
    });
  }

  function fileStamp() {
    var now = new Date();
    var month = String(now.getMonth() + 1);
    var day = String(now.getDate());
    if (month.length < 2) month = '0' + month;
    if (day.length < 2) day = '0' + day;
    return now.getFullYear() + '-' + month + '-' + day;
  }

  function downloadBlob(filename, blob) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function exportJson() {
    var json = JSON.stringify(F.buildBackup(entries), null, 2);
    downloadBlob(
      'dilensky-sesit-' + fileStamp() + '.json',
      new Blob([json], { type: 'application/json;charset=utf-8' })
    );
    toast('JSON záloha stažena.');
  }

  function exportCsv() {
    downloadBlob(
      'dilensky-sesit-' + fileStamp() + '.csv',
      new Blob([F.toCsv(entries)], { type: 'text/csv;charset=utf-8' })
    );
    toast('CSV staženo.');
  }

  function importFile(file) {
    $('data-error').textContent = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      $('data-error').textContent = 'Soubor je příliš velký.';
      return;
    }
    file.text().then(function (text) {
      var parsed = F.parseBackup(text);
      if (!parsed.ok) {
        $('data-error').textContent = parsed.error;
        return;
      }
      var when = parsed.exportedAt ? F.formatWrittenAt(parsed.exportedAt) : '';
      var body = 'Záloha' + (when ? ' z ' + when : '') + ' obsahuje ' + countRecords(parsed.entries.length) + '.\n'
        + 'V sešitu ' + recordsAre(entries.length) + '.\n\nObnovením se současná data přepíšou.';
      confirmAction({
        title: parsed.entries.length ? 'Nahradit data v sešitu?' : 'Vyprázdnit sešit?',
        body: body,
        ok: 'Nahradit data',
      }).then(function (ok) {
        if (!ok) return;
        DB.replaceAll(parsed.entries).then(function () {
          entries = parsed.entries.slice();
          var now = new Date();
          viewYear = now.getFullYear();
          viewMonth = now.getMonth();
          if ($('data-dialog').open) $('data-dialog').close();
          render();
          toast('Záloha obnovena (' + countRecords(parsed.entries.length) + ').');
        }).catch(function (err) {
          $('data-error').textContent = quotaMessage(err);
        });
      });
    }).catch(function () {
      $('data-error').textContent = 'Soubor se nepodařilo přečíst.';
    });
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) {
      var kb = bytes / 1024;
      return kb.toFixed(kb < 10 ? 1 : 0).replace('.', ',') + ' kB';
    }
    return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  }

  function setStorageStatus(text) {
    $('storage-status').textContent = text;
  }

  function updateStorageStatus() {
    if (!navigator.storage) {
      setStorageStatus('Úložiště prohlížeče není k dispozici.');
      return;
    }
    var persistedPromise = navigator.storage.persisted
      ? navigator.storage.persisted()
      : Promise.resolve(false);
    var estimatePromise = navigator.storage.estimate
      ? navigator.storage.estimate()
      : Promise.resolve(null);
    Promise.all([persistedPromise, estimatePromise]).then(function (result) {
      var persisted = result[0];
      var estimate = result[1];
      var extra = '';
      if (estimate && typeof estimate.usage === 'number') extra = ' Využito ' + formatBytes(estimate.usage) + '.';
      if (persisted) {
        setStorageStatus('Prohlížeč slíbil, že data nesmaže sám od sebe.' + extra + ' I tak si občas stáhněte zálohu.');
      } else {
        setStorageStatus('Data jsou jen v tomto zařízení. Prohlížeč je může při nedostatku místa smazat.' + extra);
      }
    }).catch(function () {
      setStorageStatus('Stav úložiště se nepodařilo zjistit. Zálohujte si data.');
    });
  }

  function requestPersist(quiet) {
    if (!navigator.storage || !navigator.storage.persist) {
      if (!quiet) setStorageStatus('Tenhle prohlížeč neumí trvalé uložení. Zálohujte si data.');
      return Promise.resolve(false);
    }
    return navigator.storage.persist().then(function (granted) {
      if (!quiet || granted) updateStorageStatus();
      if (!quiet && !granted) {
        setStorageStatus('Prohlížeč trvalé uložení teď nepovolil. Zálohujte si data exportem.');
      }
      return granted;
    }).catch(function () {
      if (!quiet) setStorageStatus('Trvalé uložení se nepodařilo vyžádat.');
      return false;
    });
  }

  function pickerMonths() {
    var set = new Set();
    var now = new Date();
    set.add(monthIndex(now.getFullYear(), now.getMonth()));
    set.add(monthIndex(viewYear, viewMonth));
    entries.forEach(function (entry) {
      var created = new Date(entry.createdAt);
      if (Number.isNaN(created.getTime())) return;
      set.add(monthIndex(created.getFullYear(), created.getMonth()));
    });
    return Array.from(set).sort(function (a, b) { return b - a; });
  }

  function openMonthPicker() {
    var list = $('month-list');
    var now = new Date();
    var current = monthIndex(now.getFullYear(), now.getMonth());
    list.replaceChildren.apply(list, pickerMonths().map(function (index) {
      var year = Math.floor(index / 12);
      var month = index % 12;
      var sum = F.summarize(entries, year, month);
      var title = F.monthTitle(year, month);
      if (index === current) title += ' · tento';
      return h('li', null, h('button', {
        type: 'button',
        class: 'month-option',
        'aria-current': year === viewYear && month === viewMonth ? 'date' : null,
        onClick: function () {
          viewYear = year;
          viewMonth = month;
          $('month-dialog').close();
          render();
        },
      },
        h('span', { text: title }),
        h('span', { class: 'month-bal ' + F.balanceClass(sum.balance), text: F.formatBalance(sum.balance) })
      ));
    }));
    $('month-dialog').showModal();
    var selected = list.querySelector('[aria-current="date"]');
    if (selected) selected.scrollIntoView({ block: 'center' });
  }

  function wireSwipe() {
    var swipe = null;
    document.addEventListener('touchstart', function (event) {
      if (event.touches.length !== 1 || document.querySelector('dialog[open]')) return;
      var target = event.target;
      if (target.closest && target.closest('button, a, input, textarea')) return;
      var touch = event.touches[0];
      swipe = { x: touch.clientX, y: touch.clientY, lock: null };
    }, { passive: true });

    document.addEventListener('touchmove', function (event) {
      if (!swipe || event.touches.length !== 1) return;
      var touch = event.touches[0];
      var dx = touch.clientX - swipe.x;
      var dy = touch.clientY - swipe.y;
      if (!swipe.lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        swipe.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      }
      if (swipe.lock === 'x') event.preventDefault();
    }, { passive: false });

    document.addEventListener('touchend', function (event) {
      if (!swipe) return;
      var touch = event.changedTouches[0];
      var dx = touch.clientX - swipe.x;
      var horizontal = swipe.lock === 'x' && Math.abs(dx) > 48;
      swipe = null;
      if (horizontal) shiftMonth(dx < 0 ? 1 : -1);
    }, { passive: true });

    document.addEventListener('touchcancel', function () { swipe = null; });
  }

  function wire() {
    $('add-expense').addEventListener('click', function () { openEntry('expense', null); });
    $('add-income').addEventListener('click', function () { openEntry('income', null); });
    $('entry-form').addEventListener('submit', saveEntry);
    $('entry-cancel').addEventListener('click', function () { $('entry-dialog').close(); });
    $('entry-dialog').addEventListener('close', function () { editing = null; });
    $('amount').addEventListener('input', updatePreview);
    $('month-prev').addEventListener('click', function () { shiftMonth(-1); });
    $('month-next').addEventListener('click', function () { shiftMonth(1); });
    $('month-label').addEventListener('click', openMonthPicker);
    $('month-close').addEventListener('click', function () { $('month-dialog').close(); });
    $('open-data').addEventListener('click', function () {
      $('data-error').textContent = '';
      updateStorageStatus();
      requestPersist(true);
      $('data-dialog').showModal();
    });
    $('data-close').addEventListener('click', function () { $('data-dialog').close(); });
    $('export-json').addEventListener('click', exportJson);
    $('export-csv').addEventListener('click', exportCsv);
    $('import-btn').addEventListener('click', function () { $('import-file').click(); });
    $('import-file').addEventListener('change', function () {
      var file = $('import-file').files && $('import-file').files[0];
      $('import-file').value = '';
      if (file) importFile(file);
    });
    $('persist-btn').addEventListener('click', function () { requestPersist(false); });
    $('confirm-cancel').addEventListener('click', function () { finishConfirm(false); });
    $('confirm-ok').addEventListener('click', function () { finishConfirm(true); });
    $('confirm-dialog').addEventListener('cancel', function (event) {
      event.preventDefault();
      finishConfirm(false);
    });
    $('install-btn').addEventListener('click', function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () {
        deferredPrompt = null;
        $('install-btn').hidden = true;
      });
    });
    window.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      deferredPrompt = event;
      $('install-btn').hidden = false;
    });
    window.addEventListener('online', renderNet);
    window.addEventListener('offline', renderNet);
    document.addEventListener('keydown', function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (document.querySelector('dialog[open]')) return;
      var tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        shiftMonth(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        shiftMonth(1);
      }
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      if (document.querySelector('dialog[open]')) return;
      DB.getAll().then(function (rows) {
        entries = rows.filter(usable);
        render();
      }).catch(function () {});
    });
    wireSwipe();
  }

  function registerWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
  }

  function boot() {
    if (location.protocol === 'file:') {
      showFatal('Sešit otevřete přes místní server, ne poklepáním na soubor. Jinak prohlížeč data neuloží a offline režim nebude fungovat.');
      return;
    }
    var now = new Date();
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    wire();
    DB.getAll().then(function (rows) {
      entries = rows.filter(usable);
      $('boot').hidden = true;
      $('shell').hidden = false;
      $('actions').hidden = false;
      render();
      requestPersist(true);
      registerWorker();
    }).catch(function () {
      showFatal('Sešit se nepodařilo otevřít. Obnovte stránku. V anonymním okně prohlížeč ukládání často blokuje.');
    });
  }

  boot();
})();
