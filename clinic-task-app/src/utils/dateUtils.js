import {
  format,
  isToday,
  isTomorrow,
  isYesterday,
  isPast,
  parseISO,
  startOfDay,
  isSameDay,
  isSameMonth,
  isSameWeek,
} from 'date-fns'

export function formatDate(dateStr) {
  if (!dateStr) return ''
  try {
    const d = parseISO(dateStr)
    if (isToday(d)) return 'Today'
    if (isTomorrow(d)) return 'Tomorrow'
    if (isYesterday(d)) return 'Yesterday'
    return format(d, 'EEE d MMM yyyy')
  } catch {
    return dateStr
  }
}

export function todayISO() {
  return format(new Date(), 'yyyy-MM-dd')
}

export function isOverdue(task) {
  if (task.completed) return false
  try {
    const d = parseISO(task.date)
    if (task.time) {
      const [h, m] = task.time.split(':').map(Number)
      const dt = new Date(d)
      dt.setHours(h, m, 0, 0)
      return isPast(dt) && !isToday(d)
    }
    return isPast(startOfDay(d)) && !isToday(d)
  } catch {
    return false
  }
}

export function isDueToday(task) {
  if (task.completed) return false
  try {
    return isToday(parseISO(task.date))
  } catch {
    return false
  }
}

export function taskDateTime(task) {
  try {
    const d = parseISO(task.date)
    if (task.time) {
      const [h, m] = task.time.split(':').map(Number)
      d.setHours(h, m, 0, 0)
    } else {
      d.setHours(23, 59, 0, 0)
    }
    return d
  } catch {
    return new Date(0)
  }
}

export { parseISO, format, isSameDay, isSameMonth, isSameWeek, isToday }
