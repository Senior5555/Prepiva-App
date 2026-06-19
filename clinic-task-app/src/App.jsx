import { useState } from 'react'
import Header from './components/Header.jsx'
import Banner from './components/Banner.jsx'
import AgendaView from './components/AgendaView.jsx'
import CalendarView from './components/CalendarView.jsx'
import TaskForm from './components/TaskForm.jsx'
import CategoryManager from './components/CategoryManager.jsx'
import { useTasks } from './hooks/useTasks.js'
import { useCategories } from './hooks/useCategories.js'
import { useNotifications } from './hooks/useNotifications.js'
import { todayISO } from './utils/dateUtils.js'

export default function App() {
  const [view, setView] = useState('agenda')
  const [showCompleted, setShowCompleted] = useState(false)
  const [taskFormState, setTaskFormState] = useState(null) // null | { initial?, prefillDate? }
  const [showCategories, setShowCategories] = useState(false)

  const { tasks, addTask, updateTask, deleteTask, completeTask, uncompleteTask } = useTasks()
  const { categories, addCategory, updateCategory, deleteCategory, getCategoryById } = useCategories()
  useNotifications(tasks)

  function handleQuickAdd(title, date) {
    addTask({ title, date, priority: 'Medium' })
  }

  function handleAddForDate(date) {
    setTaskFormState({ initial: null, prefillDate: date })
  }

  function handleFormSave(data) {
    if (taskFormState?.initial) {
      updateTask(taskFormState.initial.id, data)
    } else {
      addTask(data)
    }
    setTaskFormState(null)
  }

  function handleEdit(task) {
    setTaskFormState({ initial: task })
  }

  const sharedProps = {
    tasks,
    showCompleted,
    categories,
    getCategoryById,
    onComplete: completeTask,
    onUncomplete: uncompleteTask,
    onEdit: handleEdit,
    onDelete: deleteTask,
    onAddForDate: handleAddForDate,
  }

  const formInitial = taskFormState?.initial
    ?? (taskFormState?.prefillDate ? { date: taskFormState.prefillDate } : null)

  return (
    <div className="min-h-screen bg-gray-50">
      <Header
        view={view}
        onViewChange={setView}
        showCompleted={showCompleted}
        onToggleCompleted={() => setShowCompleted(v => !v)}
        onQuickAdd={handleQuickAdd}
        onOpenCategories={() => setShowCategories(true)}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24">
        <Banner tasks={tasks} />

        {view === 'agenda' ? (
          <AgendaView {...sharedProps} />
        ) : (
          <CalendarView {...sharedProps} />
        )}
      </main>

      {/* Floating action button */}
      <button
        onClick={() => setTaskFormState({ initial: null, prefillDate: todayISO() })}
        className="fixed bottom-6 right-5 sm:bottom-8 sm:right-8 w-14 h-14 sm:w-12 sm:h-12 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-full shadow-lg hover:shadow-xl flex items-center justify-center text-2xl font-light transition-all"
        title="New task"
      >
        +
      </button>

      {taskFormState !== null && (
        <TaskForm
          initial={formInitial}
          categories={categories}
          onSave={handleFormSave}
          onClose={() => setTaskFormState(null)}
        />
      )}

      {showCategories && (
        <CategoryManager
          categories={categories}
          onAdd={addCategory}
          onUpdate={updateCategory}
          onDelete={deleteCategory}
          onClose={() => setShowCategories(false)}
        />
      )}
    </div>
  )
}
