// STEP 3: CRUD operations (Create, Read, Update, Delete) done asynchronously.
// Every call to FakeServer returns a Promise, so we use async/await and try/catch.

// ---------- Page elements ----------
const form = document.getElementById("task-form");
const titleInput = document.getElementById("title-input");
const addBtn = document.getElementById("add-btn");
const messageEl = document.getElementById("message");
const loadingEl = document.getElementById("loading");
const loadErrorEl = document.getElementById("load-error");
const retryBtn = document.getElementById("retry-btn");
const listEl = document.getElementById("task-list");
const emptyEl = document.getElementById("empty");
const countEl = document.getElementById("count");
const speedSelect = document.getElementById("speed");
const errorsBox = document.getElementById("errors");
const resetBtn = document.getElementById("reset-btn");
const logEl = document.getElementById("log");

// ---------- What the page knows right now ----------
let tasks = [];                 // the tasks we received from the server
let loaded = false;             // true after the first successful load
const pending = new Set();      // ids of tasks that are waiting for the server
let editingId = null;           // id of the task whose title is being edited

// ---------- Messages ----------
function showMessage(text, isError) {
  messageEl.textContent = text;
  messageEl.classList.toggle("error", Boolean(isError));
}

// Turn a server error into a message the user can understand
function describeError(error) {
  if (error.status === 404) return "That task no longer exists on the server.";
  if (error.status === 400) return error.message;
  return "The server did not answer correctly, so nothing was changed. Please try again.";
}

// ---------- Drawing the list (UI for the tasks) ----------
function makeButton(text, role, label, disabled) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = role + "-btn";
  button.dataset.role = role;
  button.textContent = text;
  button.setAttribute("aria-label", label);
  button.disabled = disabled;
  return button;
}

function buildItem(task) {
  const busy = pending.has(task.id);
  const item = document.createElement("li");
  item.className = "task" + (task.done ? " done" : "") + (busy ? " pending" : "");
  item.dataset.id = task.id;

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.id = "task-" + task.id;
  checkbox.dataset.role = "check";
  checkbox.checked = task.done;
  checkbox.disabled = busy || editingId === task.id;
  checkbox.setAttribute("aria-label", "Mark as done: " + task.title);
  item.appendChild(checkbox);

  if (editingId === task.id) {
    // Editing: a small form with a text box, Save and Cancel
    const editForm = document.createElement("form");
    editForm.className = "edit-form";
    editForm.noValidate = true;

    const input = document.createElement("input");
    input.type = "text";
    input.className = "edit-input";
    input.dataset.role = "input";
    input.value = task.title;
    input.maxLength = 100;
    input.setAttribute("aria-label", "Edit task title");

    const save = makeButton("Save", "save", "Save the new title", busy);
    save.type = "submit";
    const cancel = makeButton("Cancel", "cancel", "Cancel editing", busy);

    editForm.append(input, save, cancel);
    item.appendChild(editForm);
  } else {
    const label = document.createElement("label");
    label.htmlFor = checkbox.id;
    label.className = "title";
    label.textContent = task.title;           // textContent keeps typed HTML as plain text
    item.appendChild(label);

    if (busy) {
      const saving = document.createElement("span");
      saving.className = "saving";
      saving.textContent = "Saving...";
      item.appendChild(saving);
    }

    item.appendChild(makeButton("Edit", "edit", "Edit task: " + task.title, busy));
    item.appendChild(makeButton("Delete", "delete", "Delete task: " + task.title, busy));
  }
  return item;
}

function render() {
  listEl.innerHTML = "";
  tasks.forEach(function (task) { listEl.appendChild(buildItem(task)); });

  const doneCount = tasks.filter(function (task) { return task.done; }).length;
  countEl.textContent = loaded ? tasks.length + (tasks.length === 1 ? " task, " : " tasks, ") + doneCount + " done" : "";
  emptyEl.hidden = !(loaded && tasks.length === 0);
}

// Remember which control had the keyboard focus, so we can give it back after drawing the list again
function captureFocus() {
  const active = document.activeElement;
  const item = active && active.closest ? active.closest("li[data-id]") : null;
  if (!item || !active.dataset.role) return null;
  return { id: item.dataset.id, role: active.dataset.role };
}

function restoreFocus(info) {
  if (!info || document.activeElement !== document.body) return;   // do not steal focus from somewhere else
  const target = listEl.querySelector('li[data-id="' + info.id + '"] [data-role="' + info.role + '"]');
  if (target && !target.disabled) target.focus();
}

// ---------- READ: load all tasks (GET /tasks) ----------
async function loadTasks() {
  loadingEl.hidden = false;
  loadErrorEl.hidden = true;

  try {
    tasks = await FakeServer.getTasks();
    loaded = true;
    showMessage("", false);
  } catch (error) {
    loadErrorEl.hidden = false;
  } finally {
    loadingEl.hidden = true;
    render();
  }
}

// ---------- CREATE: add a task (POST /tasks) ----------
async function createTask(title) {
  addBtn.disabled = true;
  addBtn.textContent = "Adding...";
  showMessage("Saving to the server...", false);

  try {
    const task = await FakeServer.createTask(title);
    tasks.push(task);
    titleInput.value = "";
    showMessage('Task added: "' + task.title + '".', false);
  } catch (error) {
    showMessage(describeError(error), true);       // the text stays in the box so the user can try again
  } finally {
    addBtn.disabled = false;
    addBtn.textContent = "Add";
    render();
    titleInput.focus();
  }
}

// ---------- UPDATE: change a task (PUT /tasks/:id) ----------
async function updateTask(id, changes, successMessage, focusInfo) {
  pending.add(id);
  render();
  showMessage("Saving to the server...", false);

  try {
    const updated = await FakeServer.updateTask(id, changes);
    tasks = tasks.map(function (task) { return task.id === id ? updated : task; });
    if ("title" in changes) editingId = null;
    showMessage(successMessage(updated), false);
  } catch (error) {
    showMessage(describeError(error), true);       // the task stays as it was
  } finally {
    pending.delete(id);
    render();
    restoreFocus(focusInfo);
  }
}

// ---------- DELETE: remove a task (DELETE /tasks/:id) ----------
async function deleteTask(id) {
  const task = tasks.find(function (item) { return item.id === id; });
  pending.add(id);
  render();
  showMessage("Deleting on the server...", false);

  try {
    await FakeServer.deleteTask(id);
    tasks = tasks.filter(function (item) { return item.id !== id; });
    showMessage('Task deleted: "' + task.title + '".', false);
    titleInput.focus();
  } catch (error) {
    if (error.status === 404) tasks = tasks.filter(function (item) { return item.id !== id; });
    showMessage(describeError(error), true);       // on a failure the task stays in the list
  } finally {
    pending.delete(id);
    render();
  }
}

// ---------- Buttons and form events ----------

// Add a task
form.addEventListener("submit", function (event) {
  event.preventDefault();
  const title = titleInput.value.trim();

  if (title === "") {
    showMessage("Please type a task first.", true);
    titleInput.focus();
    return;
  }
  createTask(title);
});

// Tick or untick a task (update "done")
listEl.addEventListener("change", function (event) {
  if (event.target.dataset.role !== "check") return;
  const id = Number(event.target.closest("li").dataset.id);
  const done = event.target.checked;

  updateTask(id, { done: done }, function (task) {
    return task.done ? 'Marked as done: "' + task.title + '".' : 'Marked as not done: "' + task.title + '".';
  }, captureFocus());
});

// Edit and Delete buttons
listEl.addEventListener("click", function (event) {
  const button = event.target.closest("button");
  if (!button) return;
  const id = Number(button.closest("li").dataset.id);

  if (button.dataset.role === "delete") {
    deleteTask(id);
  } else if (button.dataset.role === "edit") {
    editingId = id;
    render();
    const input = listEl.querySelector('li[data-id="' + id + '"] .edit-input');
    input.focus();
    input.select();
  } else if (button.dataset.role === "cancel") {
    editingId = null;
    render();
    restoreFocus(null);
    const editButton = listEl.querySelector('li[data-id="' + id + '"] [data-role="edit"]');
    if (editButton) editButton.focus();
  }
});

// Save an edited title (the Save button or the Enter key)
listEl.addEventListener("submit", function (event) {
  event.preventDefault();
  const item = event.target.closest("li");
  const id = Number(item.dataset.id);
  const title = item.querySelector(".edit-input").value.trim();

  if (title === "") {
    showMessage("A task needs a title.", true);
    item.querySelector(".edit-input").focus();
    return;
  }
  updateTask(id, { title: title }, function (task) {
    return 'Task renamed to "' + task.title + '".';
  }, { id: String(id), role: "edit" });
});

// The Escape key cancels editing
listEl.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && event.target.dataset.role === "input") {
    const id = event.target.closest("li").dataset.id;
    editingId = null;
    render();
    const editButton = listEl.querySelector('li[data-id="' + id + '"] [data-role="edit"]');
    if (editButton) editButton.focus();
  }
});

retryBtn.addEventListener("click", loadTasks);

// ---------- The server settings and the request log ----------
const SPEEDS = { fast: [100, 300], normal: [400, 900], slow: [1500, 2500] };
const STATUS_TEXT = { 200: "OK", 201: "Created", 400: "Bad Request", 404: "Not Found", 500: "Server Error", 503: "Service Unavailable" };

speedSelect.addEventListener("change", function () {
  FakeServer.setDelay(SPEEDS[speedSelect.value][0], SPEEDS[speedSelect.value][1]);
});

errorsBox.addEventListener("change", function () {
  FakeServer.setFailureRate(errorsBox.checked ? 0.3 : 0);
});

resetBtn.addEventListener("click", function () {
  FakeServer.reset();
  editingId = null;
  showMessage("The server data was reset.", false);
  loadTasks();
});

// Show every request the simulated server handles
FakeServer.setLogger(function (entry) {
  const line = document.createElement("li");
  line.className = entry.ok ? "ok" : "bad";
  line.textContent = entry.method + " " + entry.path + "  \u2192  " + entry.status + " " +
    (STATUS_TEXT[entry.status] || "") + "  (" + entry.ms + " ms)";
  logEl.prepend(line);
  while (logEl.children.length > 12) logEl.lastChild.remove();
});

// Start: ask the server for the tasks
loadTasks();