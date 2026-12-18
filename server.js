// STEP 2: A simulated server.
// It lives inside the browser, but it behaves like a real server:
//   - every request returns a Promise
//   - setTimeout makes the answer arrive later (like a network delay)
//   - a request can fail, so the app must handle errors

const FakeServer = (function () {
  const STORAGE_KEY = "task-manager-database";

  let delayRange = [400, 900];     // how long a request takes, in milliseconds
  let failureRate = 0;             // 0 = never fails, 0.3 = 3 out of 10 requests fail
  let logger = function () {};     // the page can listen to every request

  // ---------- The "database" (kept in the browser, so it survives a refresh) ----------
  let database = loadDatabase();

  function sampleData() {
    return {
      nextId: 4,
      tasks: [
        { id: 1, title: "Learn about Promises", done: true },
        { id: 2, title: "Build the task manager", done: false },
        { id: 3, title: "Test every button", done: false }
      ]
    };
  }

  function loadDatabase() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Array.isArray(saved.tasks) && Number.isInteger(saved.nextId)) return saved;
    } catch (error) {
      // ignore broken saved data and start again
    }
    return sampleData();
  }

  function saveDatabase() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
    } catch (error) {
      // saving is optional
    }
  }

  // Data sent over a network is a copy, so the page can never change the database directly
  function copy(data) {
    return JSON.parse(JSON.stringify(data));
  }

  // An error with an HTTP-style status number, such as 404 (not found)
  function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
  }

  // ---------- Every request goes through this function ----------
  // 1. wait for a random time with setTimeout
  // 2. maybe fail (to simulate a bad connection)
  // 3. otherwise do the work and answer with a copy of the result
  function request(method, path, work, successStatus) {
    return new Promise(function (resolve, reject) {
      const wait = Math.round(delayRange[0] + Math.random() * (delayRange[1] - delayRange[0]));

      setTimeout(function () {
        if (Math.random() < failureRate) {
          const failure = httpError(503, "Service unavailable");
          logger({ method: method, path: path, status: 503, ms: wait, ok: false });
          reject(failure);
          return;
        }

        try {
          const result = work();
          logger({ method: method, path: path, status: successStatus, ms: wait, ok: true });
          resolve(copy(result));
        } catch (error) {
          logger({ method: method, path: path, status: error.status || 500, ms: wait, ok: false });
          reject(error);
        }
      }, wait);
    });
  }

  function findTask(id) {
    return database.tasks.find(function (task) { return task.id === id; });
  }

  function cleanTitle(title) {
    const clean = String(title === undefined || title === null ? "" : title).trim();
    if (clean === "") throw httpError(400, "A task needs a title.");
    if (clean.length > 100) throw httpError(400, "The title is too long (100 characters at most).");
    return clean;
  }

  // ---------- The API: Create, Read, Update, Delete ----------
  return {
    // READ: GET /tasks
    getTasks: function () {
      return request("GET", "/tasks", function () {
        return database.tasks;
      }, 200);
    },

    // CREATE: POST /tasks
    createTask: function (title) {
      return request("POST", "/tasks", function () {
        const task = { id: database.nextId++, title: cleanTitle(title), done: false };
        database.tasks.push(task);
        saveDatabase();
        return task;
      }, 201);
    },

    // UPDATE: PUT /tasks/:id   (changes can have a title and/or done)
    updateTask: function (id, changes) {
      return request("PUT", "/tasks/" + id, function () {
        const task = findTask(id);
        if (!task) throw httpError(404, "That task does not exist.");

        if ("title" in changes) task.title = cleanTitle(changes.title);
        if ("done" in changes) task.done = Boolean(changes.done);
        saveDatabase();
        return task;
      }, 200);
    },

    // DELETE: DELETE /tasks/:id
    deleteTask: function (id) {
      return request("DELETE", "/tasks/" + id, function () {
        const index = database.tasks.findIndex(function (task) { return task.id === id; });
        if (index === -1) throw httpError(404, "That task does not exist.");

        database.tasks.splice(index, 1);
        saveDatabase();
        return { id: id };
      }, 200);
    },

    // ---------- Settings for the demo ----------
    setDelay: function (min, max) { delayRange = [min, max]; },
    setFailureRate: function (rate) { failureRate = rate; },
    setLogger: function (callback) { logger = callback; },
    reset: function () { database = sampleData(); saveDatabase(); }
  };
})();