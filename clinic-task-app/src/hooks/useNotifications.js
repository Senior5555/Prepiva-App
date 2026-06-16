import { useEffect, useRef, useCallback } from 'react'
import { storage } from '../data/storage.js'
import { parseISO } from 'date-fns'

export function useNotifications(tasks) {
  const permissionRef = useRef(Notification.permission)

  const requestPermission = useCallback(async () => {
    if (Notification.permission === 'default') {
      const result = await Notification.requestPermission()
      permissionRef.current = result
    }
  }, [])

  useEffect(() => {
    requestPermission()
  }, [requestPermission])

  useEffect(() => {
    const interval = setInterval(() => {
      if (Notification.permission !== 'granted') return

      const now = new Date()
      const notified = storage.getNotified()
      let changed = false

      tasks.forEach((task) => {
        if (task.completed || !task.time) return

        try {
          const d = parseISO(task.date)
          const [h, m] = task.time.split(':').map(Number)
          d.setHours(h, m, 0, 0)

          const reminderMs = (task.reminderMinutes ?? 10) * 60 * 1000
          const fireAt = d.getTime() - reminderMs
          const key = `${task.id}_${d.getTime()}`

          if (!notified[key] && now.getTime() >= fireAt && now.getTime() < d.getTime() + 60000) {
            new Notification('Clinic Reminder', {
              body: task.reminderMinutes > 0
                ? `${task.title} in ${task.reminderMinutes} min`
                : task.title,
              tag: key,
            })
            notified[key] = true
            changed = true
          }
        } catch {
          // skip malformed task
        }
      })

      if (changed) storage.setNotified(notified)
    }, 30_000)

    return () => clearInterval(interval)
  }, [tasks])

  return { requestPermission }
}
