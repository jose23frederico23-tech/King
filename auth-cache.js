(function () {
  const DB_NAME = 'king-study-cache';
  const DB_VERSION = 3;
  let databasePromise;

  function openDatabase() {
    if (!('indexedDB' in window)) {
      return Promise.reject(new Error('Este navegador não suporta o cache de conversas.'));
    }
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains('userConversations')) {
            const store = database.createObjectStore('userConversations', { keyPath: ['userId', 'id'] });
            store.createIndex('userId', 'userId', { unique: false });
          }
          if (!database.objectStoreNames.contains('userMessages')) {
            const store = database.createObjectStore('userMessages', { keyPath: ['userId', 'id'] });
            store.createIndex('userId', 'userId', { unique: false });
            store.createIndex('conversationId', 'conversationId', { unique: false });
          }
          if (!database.objectStoreNames.contains('studyResults')) {
            const store = database.createObjectStore('studyResults', { keyPath: ['userId', 'id'] });
            store.createIndex('userId', 'userId', { unique: false });
          }
          if (database.objectStoreNames.contains('conversations')) {
            const oldStore = request.transaction.objectStore('conversations');
            const cursorRequest = oldStore.openCursor();
            cursorRequest.onsuccess = () => {
              const cursor = cursorRequest.result;
              if (!cursor) return;
              if (cursor.value.userId) {
                request.transaction.objectStore('userConversations').put(cursor.value);
              }
              cursor.continue();
            };
          }
          if (database.objectStoreNames.contains('messages')) {
            const oldStore = request.transaction.objectStore('messages');
            const cursorRequest = oldStore.openCursor();
            cursorRequest.onsuccess = () => {
              const cursor = cursorRequest.result;
              if (!cursor) return;
              if (cursor.value.userId) {
                request.transaction.objectStore('userMessages').put(cursor.value);
              }
              cursor.continue();
            };
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => {
          databasePromise = null;
          reject(request.error || new Error('Não foi possível abrir o cache local.'));
        };
        request.onblocked = () => reject(new Error('O cache local está ocupado por outra janela.'));
      });
    }
    return databasePromise;
  }

  function transactionDone(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Falha ao atualizar o cache local.'));
      transaction.onabort = () => reject(transaction.error || new Error('A atualização do cache local foi cancelada.'));
    });
  }

  async function getAllByIndex(storeName, indexName, value) {
    const database = await openDatabase();
    const transaction = database.transaction(storeName, 'readonly');
    const request = transaction.objectStore(storeName).index(indexName).getAll(IDBKeyRange.only(value));
    const items = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Não foi possível ler o cache local.'));
    });
    await transactionDone(transaction);
    return items;
  }

  async function put(storeName, item) {
    const database = await openDatabase();
    const transaction = database.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).put(item);
    await transactionDone(transaction);
  }

  async function getConversations(userId) {
    const conversations = await getAllByIndex('userConversations', 'userId', userId);
    return conversations.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }

  async function getMessages(userId, conversationId) {
    const messages = await getAllByIndex('userMessages', 'conversationId', conversationId);
    return messages
      .filter((message) => message.userId === userId)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  }

  async function getStudyResults(userId) {
    const results = await getAllByIndex('studyResults', 'userId', userId);
    return results
      .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))
      .map((result) => {
        const copy = { ...result };
        delete copy.userId;
        delete copy.syncStatus;
        return copy;
      });
  }

  async function cacheConversation(userId, conversation, syncStatus = 'synced') {
    await put('userConversations', {
      id: conversation.id,
      userId,
      title: conversation.title,
      createdAt: conversation.created_at || conversation.createdAt || new Date().toISOString(),
      updatedAt: conversation.updated_at || conversation.updatedAt || new Date().toISOString(),
      syncStatus
    });
  }

  async function cacheMessage(userId, message, syncStatus = 'synced') {
    await put('userMessages', {
      id: message.id,
      userId,
      conversationId: message.conversation_id || message.conversationId,
      role: message.role,
      content: message.content,
      createdAt: message.created_at || message.createdAt || new Date().toISOString(),
      syncStatus
    });
  }

  async function cacheStudyResult(userId, result, syncStatus = 'synced') {
    await put('studyResults', { ...result, userId, syncStatus });
  }

  async function removeMessage(userId, messageId) {
    const database = await openDatabase();
    const transaction = database.transaction('userMessages', 'readwrite');
    const store = transaction.objectStore('userMessages');
    const existing = await new Promise((resolve, reject) => {
      const request = store.get([userId, messageId]);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Não foi possível verificar o cache.'));
    });
    if (existing?.userId === userId) store.delete(messageId);
    await transactionDone(transaction);
  }

  async function deleteConversation(userId, conversationId) {
    const database = await openDatabase();
    const transaction = database.transaction(['userConversations', 'userMessages'], 'readwrite');
    const conversations = transaction.objectStore('userConversations');
    const existing = await new Promise((resolve, reject) => {
      const request = conversations.get([userId, conversationId]);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Não foi possível verificar o cache.'));
    });
    if (existing?.userId === userId) conversations.delete([userId, conversationId]);

    const messages = transaction.objectStore('userMessages');
    const request = messages.index('conversationId').openCursor(IDBKeyRange.only(conversationId));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (cursor.value.userId === userId) cursor.delete();
      cursor.continue();
    };
    await transactionDone(transaction);
  }

  async function clearUser(userId) {
    const database = await openDatabase();
    const transaction = database.transaction(['userConversations', 'userMessages', 'studyResults'], 'readwrite');
    for (const storeName of ['userConversations', 'userMessages', 'studyResults']) {
      const request = transaction.objectStore(storeName).index('userId').openCursor(IDBKeyRange.only(userId));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        cursor.delete();
        cursor.continue();
      };
    }
    await transactionDone(transaction);
  }

  window.KingCache = {
    cacheConversation,
    cacheMessage,
    cacheStudyResult,
    clearUser,
    deleteConversation,
    getConversations,
    getMessages,
    getStudyResults,
    removeMessage
  };
})();
