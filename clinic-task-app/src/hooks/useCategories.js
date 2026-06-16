import { useState, useCallback } from 'react'
import { storage } from '../data/storage.js'
import { DEFAULT_CATEGORIES } from '../data/defaults.js'
import { nanoid } from '../utils/nanoid.js'

function seed() {
  const stored = storage.getCategories()
  if (stored) return stored
  storage.setCategories(DEFAULT_CATEGORIES)
  return DEFAULT_CATEGORIES
}

export function useCategories() {
  const [categories, setCategories] = useState(() => seed())

  const save = useCallback((cats) => {
    setCategories(cats)
    storage.setCategories(cats)
  }, [])

  const addCategory = useCallback((name, colour) => {
    save([...categories, { id: nanoid(), name, colour }])
  }, [categories, save])

  const updateCategory = useCallback((id, patch) => {
    save(categories.map(c => c.id === id ? { ...c, ...patch } : c))
  }, [categories, save])

  const deleteCategory = useCallback((id) => {
    save(categories.filter(c => c.id !== id))
  }, [categories, save])

  const getCategoryById = useCallback((id) => {
    return categories.find(c => c.id === id)
  }, [categories])

  return { categories, addCategory, updateCategory, deleteCategory, getCategoryById }
}
