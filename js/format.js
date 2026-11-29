(function () {
  'use strict';

  var MONTHS = [
    'leden', 'únor', 'březen', 'duben', 'květen', 'červen',
    'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec',
  ];
  var MAX_AMOUNT = 999999999.99;
  var NBSP = '\u00a0';

  function roundMoney(amount) {
    var n = Number(amount);
    if (!Number.isFinite(n)) return NaN;
    return Math.round(n * 100) / 100;
  }

  function formatCzk(amount) {
    var n = roundMoney(amount);
    if (!Number.isFinite(n)) n = 0;
    var negative = n < 0;
    var halere = Math.round(Math.abs(n) * 100);
    var hasFraction = halere % 100 !== 0;
    var fixed = (halere / 100).toFixed(hasFraction ? 2 : 0);
    var parts = fixed.split('.');
    var grouped = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
    var body = parts[1] ? grouped + ',' + parts[1] : grouped;
    return (negative ? '−' : '') + body + NBSP + 'Kč';
  }

  function formatBalance(amount) {
    var n = roundMoney(amount);
    if (!Number.isFinite(n) || n === 0) return formatCzk(0);
    if (n > 0) return '+' + formatCzk(n);
    return '−' + formatCzk(Math.abs(n));
  }

  function balanceClass(amount) {
    var n = roundMoney(amount);
    if (n > 0) return 'pos';
    if (n < 0) return 'neg';
    return 'zero';
  }

  function formatWrittenAt(value) {
    var date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    var minutes = String(date.getMinutes());
    if (minutes.length < 2) minutes = '0' + minutes;
    return date.getDate() + '. ' + (date.getMonth() + 1) + '. ' + date.getFullYear() + ' ' + date.getHours() + ':' + minutes;
  }

  function monthTitle(year, monthIndex) {
    var name = MONTHS[monthIndex];
    if (!name) return String(year);
    return name.charAt(0).toUpperCase() + name.slice(1) + ' ' + year;
  }

  function parseAmount(raw) {
    if (typeof raw !== 'string') return null;
    var source = raw.trim().replace(/[\s\u00a0\u202f]/g, '');
    if (!source) return null;
    var lastComma = source.lastIndexOf(',');
    var lastDot = source.lastIndexOf('.');
    if (lastComma >= 0 && lastDot >= 0) {
      var decimalAt = lastComma > lastDot ? lastComma : lastDot;
      var whole = source.slice(0, decimalAt).replace(/[.,]/g, '');
      var fraction = source.slice(decimalAt + 1).replace(/[.,]/g, '');
      source = whole + '.' + fraction;
    } else {
      source = source.replace(',', '.');
    }
    if (!/^\d+(\.\d+)?$/.test(source)) return null;
    var value = Number(source);
    if (!Number.isFinite(value) || value <= 0) return null;
    var rounded = roundMoney(value);
    if (!(rounded > 0) || rounded > MAX_AMOUNT) return null;
    return rounded;
  }

  function formatCsvAmount(amount) {
    return roundMoney(amount).toFixed(2).replace('.', ',');
  }

  function csvField(value) {
    var text = value == null ? '' : String(value);
    if (/[;"\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function csvSafeNote(value) {
    var text = value == null ? '' : String(value);
    if (/^[=+\-@]/.test(text)) text = "'" + text;
    return csvField(text);
  }

  function byOldest(a, b) {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    if (a.id === b.id) return 0;
    return a.id < b.id ? -1 : 1;
  }

  function compareNewest(a, b) {
    return -byOldest(a, b);
  }

  function toCsv(entries) {
    var rows = entries.slice().sort(byOldest);
    var lines = ['Datum;Typ;Částka;Popis'];
    for (var i = 0; i < rows.length; i += 1) {
      var entry = rows[i];
      var kind = entry.type === 'income' ? 'Příjem' : 'Výdaj';
      lines.push([
        csvField(formatWrittenAt(entry.createdAt)),
        csvField(kind),
        csvField(formatCsvAmount(entry.amount)),
        csvSafeNote(entry.note || ''),
      ].join(';'));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function buildBackup(entries) {
    var rows = entries.slice().sort(byOldest).map(function (entry) {
      return {
        id: entry.id,
        type: entry.type,
        amount: roundMoney(entry.amount),
        note: entry.note || '',
        createdAt: entry.createdAt,
      };
    });
    return {
      app: 'dilensky-sesit',
      version: 1,
      exportedAt: new Date().toISOString(),
      entries: rows,
    };
  }

  function fail(error) {
    return { ok: false, error: error };
  }

  function cleanEntry(raw) {
    if (!raw || typeof raw !== 'object') return fail('Záloha obsahuje neplatný záznam.');
    if (typeof raw.id !== 'string' || !/^[A-Za-z0-9._:-]{1,80}$/.test(raw.id)) {
      return fail('Záloha obsahuje záznam bez platného identifikátoru.');
    }
    if (raw.type !== 'expense' && raw.type !== 'income') {
      return fail('Záloha obsahuje záznam neznámého typu.');
    }
    if (typeof raw.amount !== 'number' || !Number.isFinite(raw.amount)) {
      return fail('Záloha obsahuje záznam bez částky.');
    }
    var amount = roundMoney(raw.amount);
    if (!(amount > 0) || amount > MAX_AMOUNT) {
      return fail('Záloha obsahuje záznam s neplatnou částkou.');
    }
    var note = raw.note == null ? '' : String(raw.note).trim();
    if (note.length > 400) return fail('Záloha obsahuje příliš dlouhý popis.');
    if (raw.type === 'expense' && !note) return fail('Záloha obsahuje výdaj bez popisu.');
    if (typeof raw.createdAt !== 'string') return fail('Záloha obsahuje záznam bez data.');
    var created = new Date(raw.createdAt);
    if (Number.isNaN(created.getTime())) return fail('Záloha obsahuje záznam bez data.');
    return {
      ok: true,
      entry: {
        id: raw.id,
        type: raw.type,
        amount: amount,
        note: note,
        createdAt: created.toISOString(),
      },
    };
  }

  function parseBackup(input) {
    var data = input;
    if (typeof input === 'string') {
      try {
        data = JSON.parse(input);
      } catch (error) {
        return fail('Soubor není platný JSON.');
      }
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return fail('Soubor není záloha dílenského sešitu.');
    }
    if (data.app !== 'dilensky-sesit') return fail('Soubor není záloha dílenského sešitu.');
    if (data.version !== 1) return fail('Tahle verze zálohy se nedá načíst.');
    if (!Array.isArray(data.entries)) return fail('V záloze chybí záznamy.');
    var seen = Object.create(null);
    var entries = [];
    for (var i = 0; i < data.entries.length; i += 1) {
      var cleaned = cleanEntry(data.entries[i]);
      if (!cleaned.ok) return cleaned;
      if (seen[cleaned.entry.id]) return fail('Záloha obsahuje duplicitní záznam.');
      seen[cleaned.entry.id] = true;
      entries.push(cleaned.entry);
    }
    return {
      ok: true,
      entries: entries,
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
    };
  }

  function summarize(entries, year, monthIndex) {
    var expense = 0;
    var income = 0;
    var allExpense = 0;
    var allIncome = 0;
    for (var i = 0; i < entries.length; i += 1) {
      var entry = entries[i];
      if (typeof entry.amount !== 'number' || !Number.isFinite(entry.amount)) continue;
      var halere = Math.round(entry.amount * 100);
      var created = new Date(entry.createdAt);
      var inMonth = !Number.isNaN(created.getTime()) && created.getFullYear() === year && created.getMonth() === monthIndex;
      if (entry.type === 'expense') {
        allExpense += halere;
        if (inMonth) expense += halere;
      } else if (entry.type === 'income') {
        allIncome += halere;
        if (inMonth) income += halere;
      }
    }
    return {
      expense: expense / 100,
      income: income / 100,
      balance: (income - expense) / 100,
      allExpense: allExpense / 100,
      allIncome: allIncome / 100,
      allBalance: (allIncome - allExpense) / 100,
    };
  }

  var api = {
    formatCzk: formatCzk,
    formatBalance: formatBalance,
    balanceClass: balanceClass,
    formatWrittenAt: formatWrittenAt,
    monthTitle: monthTitle,
    parseAmount: parseAmount,
    formatCsvAmount: formatCsvAmount,
    toCsv: toCsv,
    buildBackup: buildBackup,
    parseBackup: parseBackup,
    summarize: summarize,
    compareNewest: compareNewest,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.SesitFormat = api;
})();
