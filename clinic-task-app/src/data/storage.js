const KEYS = {
  TASKS: 'clinic_tasks_v1',
  CATEGORIES: 'clinic_categories_v1',
  SETTINGS: 'clinic_settings_v1',
  NOTIFIED: 'clinic_notified_v1',
}

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // quota exceeded — fail silently
  }
}

export const storage = {
  getTasks: () => read(KEYS.TASKS, []),
  setTasks: (tasks) => write(KEYS.TASKS, tasks),

  getCategories: () => read(KEYS.CATEGORIES, null),
  setCategories: (cats) => write(KEYS.CATEGORIES, cats),

  getSettings: () => read(KEYS.SETTINGS, {}),
  setSettings: (s) => write(KEYS.SETTINGS, s),

  getNotified: () => read(KEYS.NOTIFIED, {}),
  setNotified: (n) => write(KEYS.NOTIFIED, n),
}
