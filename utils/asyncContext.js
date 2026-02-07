const { AsyncLocalStorage } = require('async_hooks');
const db = require('../utils/db');

const asyncLocalStorage = new AsyncLocalStorage();

// Ambil userId dari context
function getUserId() {
  const store = asyncLocalStorage.getStore();
  return store ? store.get('userId') : null;
}

module.exports = {
  asyncLocalStorage,
  getUserId,
};
