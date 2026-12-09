/*
 * RuangTenang shared portal contract — v1
 * Digunakan bersama oleh portal Customer, Admin, dan Konsultan.
 * Mode: cache tampilan dalam memori. Sumber data akun, profil, booking, pembayaran, favorit, dan notifikasi diambil melalui API aplikasi.
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  var KEYS = Object.freeze({
    bookings: 'ruangtenang.v1.bookings',
    payments: 'ruangtenang.v1.payments',
    notifications: 'ruangtenang.v1.notifications',
    favorites: 'ruangtenang.v1.favorites',
    customers: 'ruangtenang.v1.customers',
    consultants: 'ruangtenang.v1.consultants',
    customerSession: 'ruangtenangCustomer',
    bookingIntent: 'ruangtenangBookingIntent'
  });

  var recordsByKey = new Map();

  function read(key, fallback) {
    return recordsByKey.has(key) ? recordsByKey.get(key) : fallback;
  }

  function write(key, value) {
    recordsByKey.set(key, value);
    try {
      global.dispatchEvent(new CustomEvent('ruangtenang:data-change', {
        detail: { key: key, version: VERSION }
      }));
    } catch (error) {
      // Event hanya membantu pembaruan antartampilan; penyimpanan tetap berjalan.
    }
    return value;
  }

  function list(key) {
    var value = read(key, []);
    return Array.isArray(value) ? value : [];
  }

  function upsert(key, record, idField) {
    idField = idField || 'id';
    var records = list(key);
    var index = records.findIndex(function (item) {
      return item && item[idField] === record[idField];
    });
    if (index >= 0) records[index] = record;
    else records.unshift(record);
    write(key, records);
    return record;
  }

  function createId(prefix) {
    var stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    var random = Math.random().toString(36).slice(2, 7).toUpperCase();
    return (prefix || 'RT') + '-' + stamp + '-' + random;
  }

  function byCustomer(records, email) {
    var normalized = String(email || '').trim().toLowerCase();
    return records.filter(function (record) {
      return String(record.customerEmail || '').trim().toLowerCase() === normalized;
    });
  }

  function addNotification(notification) {
    var record = Object.assign({
      id: createId('RT-NF'),
      createdAt: new Date().toISOString(),
      read: false
    }, notification);
    upsert(KEYS.notifications, record);
    return record;
  }

  global.RuangTenangPortal = Object.freeze({
    version: VERSION,
    mode: 'api-cache',
    keys: KEYS,
    read: read,
    write: write,
    list: list,
    upsert: upsert,
    createId: createId,
    byCustomer: byCustomer,
    addNotification: addNotification,
    getBookings: function (email) { return byCustomer(list(KEYS.bookings), email); },
    saveBooking: function (booking) { return upsert(KEYS.bookings, booking); },
    getPayments: function (email) { return byCustomer(list(KEYS.payments), email); },
    savePayment: function (payment) { return upsert(KEYS.payments, payment); },
    getNotifications: function (email) { return byCustomer(list(KEYS.notifications), email); },
    getFavorites: function (email) { return byCustomer(list(KEYS.favorites), email); },
    saveFavorite: function (favorite) { return upsert(KEYS.favorites, favorite); },
    removeFavorite: function (id) {
      write(KEYS.favorites, list(KEYS.favorites).filter(function (item) { return item.id !== id; }));
    }
  });
})(window);
