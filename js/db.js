(function () {
  'use strict';

  var DB_NAME = 'dilensky-sesit';
  var STORE = 'entries';
  var dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!('indexedDB' in globalThis)) {
        dbPromise = null;
        reject(new Error('no-idb'));
        return;
      }
      var request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () {
        dbPromise = null;
        reject(request.error || new Error('idb-open'));
      };
      request.onblocked = function () {
        dbPromise = null;
        reject(new Error('idb-blocked'));
      };
    });
    return dbPromise;
  }

  function run(mode, work) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, mode);
        var store = tx.objectStore(STORE);
        var result;
        try {
          result = work(store);
        } catch (error) {
          reject(error);
          return;
        }
        tx.oncomplete = function () { resolve(result); };
        tx.onerror = function () { reject(tx.error || new Error('idb-tx')); };
        tx.onabort = function () { reject(tx.error || new Error('idb-abort')); };
      });
    });
  }

  function getAll() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readonly');
        var request = tx.objectStore(STORE).getAll();
        request.onsuccess = function () { resolve(request.result || []); };
        request.onerror = function () { reject(request.error || new Error('idb-read')); };
      });
    });
  }

  function put(entry) {
    return run('readwrite', function (store) {
      store.put(entry);
    });
  }

  function remove(id) {
    return run('readwrite', function (store) {
      store.delete(id);
    });
  }

  function replaceAll(entries) {
    return run('readwrite', function (store) {
      store.clear();
      for (var i = 0; i < entries.length; i += 1) store.put(entries[i]);
    });
  }

  globalThis.SesitDB = {
    getAll: getAll,
    put: put,
    remove: remove,
    replaceAll: replaceAll,
  };
})();
