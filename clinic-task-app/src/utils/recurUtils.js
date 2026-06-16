import { parseISO, addDays, addWeeks, addMonths, format } from 'date-fns'
import { nanoid } from '../utils/nanoid.js'

export function nextOccurrenceDate(task) {
  const base = parseISO(task.date)

  if (task.recurType === 'daily') {
    return format(addDays(base, 1), 'yyyy-MM-dd')
  }

  if (task.recurType === 'weekly') {
    const dayIndex = task.recurDay ?? base.getDay()
    let next = addWeeks(base, 1)
    // snap to the correct weekday
    while (next.getDay() !== dayIndex) {
      next = addDays(next, 1)
    }
    return format(next, 'yyyy-MM-dd')
  }

  if (task.recurType === 'fortnightly') {
    return format(addWeeks(base, 2), 'yyyy-MM-dd')
  }

  if (task.recurType === 'monthly') {
    return format(addMonths(base, 1), 'yyyy-MM-dd')
  }

  return null
}

export function buildNextOccurrence(task) {
  const nextDate = nextOccurrenceDate(task)
  if (!nextDate) return null

  return {
    ...task,
    id: nanoid(),
    date: nextDate,
    completed: false,
    completedAt: undefined,
    recurParentId: task.recurParentId ?? task.id,
  }
}
