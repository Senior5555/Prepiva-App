import { useState, useCallback } from 'react'
import { storage } from '../data/storage.js'
import { nanoid } from '../utils/nanoid.js'
import { buildNextOccurrence } from '../utils/recurUtils.js'

export function useTasks() {
  const [tasks, setTasks] = useState(() => storage.getTasks())

  const save = useCallback((updated) => {
    setTasks(updated)
    storage.setTasks(updated)
  }, [])

  const addTask = useCallback((taskData) => {
    const task = {
      id: nanoid(),
      title: taskData.title,
      notes: taskData.notes ?? '',
      date: taskData.date,
      time: taskData.time ?? '',
      priority: taskData.priority ?? 'Medium',
      categoryId: taskData.categoryId ?? '',
      completed: false,
      recurType: taskData.recurType ?? 'none',
      recurDay: taskData.recurDay ?? null,
      recurParentId: null,
      reminderMinutes: taskData.reminderMinutes ?? 10,
      createdAt: new Date().toISOString(),
    }
    save([...tasks, task])
    return task
  }, [tasks, save])

  const updateTask = useCallback((id, patch) => {
    save(tasks.map(t => t.id === id ? { ...t, ...patch } : t))
  }, [tasks, save])

  const deleteTask = useCallback((id) => {
    save(tasks.filter(t => t.id !== id))
  }, [tasks, save])

  const completeTask = useCallback((id) => {
    const task = tasks.find(t => t.id === id)
    if (!task) return

    const updated = tasks.map(t =>
      t.id === id ? { ...t, completed: true, completedAt: new Date().toISOString() } : t
    )

    // auto-generate next occurrence for recurring tasks
    if (task.recurType && task.recurType !== 'none') {
      const next = buildNextOccurrence(task)
      if (next) {
        // only add if no future occurrence already exists
        const alreadyExists = updated.some(
          t => !t.completed &&
               (t.recurParentId === (task.recurParentId ?? task.id) || t.id === task.recurParentId) &&
               t.date === next.date
        )
        if (!alreadyExists) updated.push(next)
      }
    }

    save(updated)
  }, [tasks, save])

  const uncompleteTask = useCallback((id) => {
    save(tasks.map(t => t.id === id ? { ...t, completed: false, completedAt: undefined } : t))
  }, [tasks, save])

  return { tasks, addTask, updateTask, deleteTask, completeTask, uncompleteTask }
}
