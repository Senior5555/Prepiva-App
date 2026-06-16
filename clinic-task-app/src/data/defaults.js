export const DEFAULT_CATEGORIES = [
  { id: 'cat_admin',   name: 'Admin',              colour: '#6366f1' },
  { id: 'cat_billing', name: 'Billing',             colour: '#0ea5e9' },
  { id: 'cat_debtor',  name: 'Debtor follow-up',    colour: '#f59e0b' },
  { id: 'cat_personal',name: 'Personal',            colour: '#10b981' },
  { id: 'cat_other',   name: 'Other',               colour: '#8b5cf6' },
]

export const PRIORITY_COLOURS = {
  High:   { bg: 'bg-red-100',    text: 'text-red-700',    border: 'border-red-300',    dot: 'bg-red-500'    },
  Medium: { bg: 'bg-amber-100',  text: 'text-amber-700',  border: 'border-amber-300',  dot: 'bg-amber-500'  },
  Low:    { bg: 'bg-gray-100',   text: 'text-gray-600',   border: 'border-gray-300',   dot: 'bg-gray-400'   },
}

export const RECUR_LABELS = {
  none:        'No recurrence',
  daily:       'Daily',
  weekly:      'Weekly',
  fortnightly: 'Fortnightly',
  monthly:     'Monthly',
}

export const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
