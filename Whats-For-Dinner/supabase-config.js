// Supabase configuration
const SUPABASE_URL = 'https://kdcgqthtkxavmisfzzql.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtkY2dxdGh0a3hhdm1pc2Z6enFsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTIxMjc1NTUsImV4cCI6MjA2NzcwMzU1NX0.wpGZ-SG0bJImMLMUlIgEDMDM5HkHB6IIJjynB3wJrv4';

// Initialize Supabase client
// NOTE: Cloud storage is disabled by default. To enable:
// 1. Set up Supabase database tables (see CLOUD_SETUP.md)
// 2. Change isCloudStorageEnabled to true below
let supabase;
let isCloudStorageEnabled = false; // Disabled by default - set to true after Supabase setup

if (isCloudStorageEnabled) {
  try {
    // Load Supabase from CDN with timeout and retry logic
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
    
    let loadTimeout = setTimeout(() => {
      console.warn('⚠️ Supabase loading timeout, falling back to localStorage');
      isCloudStorageEnabled = false;
    }, 10000); // 10 second timeout
    
    script.onload = () => {
      clearTimeout(loadTimeout);
      try {
        supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        isCloudStorageEnabled = true;
        console.log('☁️ Supabase initialized successfully');
      } catch (error) {
        console.error('❌ Error initializing Supabase client:', error);
        isCloudStorageEnabled = false;
      }
    };
    
    script.onerror = (error) => {
      clearTimeout(loadTimeout);
      console.error('❌ Error loading Supabase script:', error);
      isCloudStorageEnabled = false;
    };
    
    document.head.appendChild(script);
  } catch (error) {
    console.error('❌ Error setting up Supabase:', error);
    isCloudStorageEnabled = false;
  }
}

// Helper functions for localStorage fallback
function saveToLocalStorage(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (error) {
    // Silent fallback
  }
}

function loadFromLocalStorage(key, defaultValue = []) {
  try {
    const stored = localStorage.getItem(key);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (error) {
    // Silent fallback
  }
  return defaultValue;
}

// Custom Meals Cloud Functions
async function saveCustomMealsToCloud() {
  if (!isCloudStorageEnabled || !supabase) {
    saveToLocalStorage('customMeals', customMeals);
    return true;
  }

  try {
    // Clear existing custom meals first
    await supabase.from('meals').delete().eq('is_custom', true);

    // Filter and validate custom meals before saving
    const validCustomMeals = Array.isArray(customMeals) ? 
      customMeals.filter(meal => 
        meal && 
        typeof meal === 'object' && 
        meal.name && 
        Array.isArray(meal.ingredients) && 
        meal.ingredients.length > 0
      ) : [];

    if (validCustomMeals.length > 0) {
      const mealsToInsert = validCustomMeals.map(meal => ({
        name: meal.name,
        is_custom: true,
        ingredients: meal.ingredients || [],
        steps: meal.steps || ['Cooking instructions not provided'],
        cook_time: meal.cook_time || 'Not specified',
        dietary_filters: meal.dietary_filters || []
      }));

      const { error } = await supabase.from('meals').insert(mealsToInsert);
      if (error) throw error;
      
      console.log('☁️ Custom meals saved to Supabase:', validCustomMeals.length);
    }

    // Also save to localStorage as backup
    saveToLocalStorage('customMeals', validCustomMeals);
    return true;
  } catch (error) {
    console.error('❌ Error saving custom meals to Supabase:', error);
    saveToLocalStorage('customMeals', customMeals);
    return false;
  }
}

async function loadCustomMealsFromCloud() {
  if (!isCloudStorageEnabled || !supabase) {
    console.log('📱 Cloud storage not available, loading from localStorage');
    const localMeals = loadFromLocalStorage('customMeals', []);
    return formatMeals(localMeals);
  }

  try {
    // Load only custom meals from the unified meals table
    const { data, error } = await supabase
      .from('meals')
      .select('*')
      .eq('is_custom', true)
      .order('created_at', { ascending: true });

    if (error) throw error;

    const cloudMeals = data.map(meal => ({
      name: meal.name,
      ingredients: meal.ingredients || [],
      isCustom: true,
      steps: meal.steps || ['Cooking instructions not provided'],
      cook_time: meal.cook_time || 'Not specified',
      dietary_filters: meal.dietary_filters || []
    }));

    console.log('☁️ Custom meals loaded from Supabase:', cloudMeals.length);
    
    // Save to localStorage as backup
    saveToLocalStorage('customMeals', cloudMeals);
    
    return cloudMeals;
  } catch (error) {
    console.error('❌ Error loading custom meals from Supabase, falling back to localStorage:', error);
    const localMeals = loadFromLocalStorage('customMeals', []);
    return formatMeals(localMeals);
  }
}

// Grocery Data Cloud Functions
async function saveGroceryDataToCloud() {
  if (!isCloudStorageEnabled || !supabase) {
    console.log('📱 Cloud storage not available, using localStorage');
    const groceryData = {
      items: groceryList || [],
      item_prices: itemPrices || {},
      item_quantities: itemQuantities || {},
      item_aisles: itemAisles || {},
      remembered_prices: rememberedPrices || {},
      remembered_aisles: rememberedAisles || {},
      custom_aisles: customAisles || []
    };
    saveToLocalStorage('groceryData', groceryData);
    return true;
  }

  try {
    // Ensure we have valid data before saving
    const validGroceryList = Array.isArray(groceryList) ? groceryList : [];
    const validItemPrices = itemPrices && typeof itemPrices === 'object' ? itemPrices : {};
    const validItemQuantities = itemQuantities && typeof itemQuantities === 'object' ? itemQuantities : {};
    const validItemAisles = itemAisles && typeof itemAisles === 'object' ? itemAisles : {};
    const validRememberedPrices = rememberedPrices && typeof rememberedPrices === 'object' ? rememberedPrices : {};
    const validRememberedAisles = rememberedAisles && typeof rememberedAisles === 'object' ? rememberedAisles : {};
    const validCustomAisles = Array.isArray(customAisles) ? customAisles : [];

    const groceryData = {
      items: validGroceryList,
      aisle_data: {
        item_prices: validItemPrices,
        item_quantities: validItemQuantities,
        item_aisles: validItemAisles,
        remembered_prices: validRememberedPrices,
        remembered_aisles: validRememberedAisles,
        custom_aisles: validCustomAisles
      },
      week_plan: {} // For future meal planning features
    };

    // Also save to localStorage as backup
    const localBackup = {
      items: validGroceryList,
      item_prices: validItemPrices,
      item_quantities: validItemQuantities,
      item_aisles: validItemAisles,
      remembered_prices: validRememberedPrices,
      remembered_aisles: validRememberedAisles,
      custom_aisles: validCustomAisles
    };
    saveToLocalStorage('groceryData', localBackup);

    // Delete existing grocery data and insert new
    await supabase.from('grocery_lists').delete().neq('id', 0);
    const { error } = await supabase.from('grocery_lists').insert([groceryData]);

    if (error) throw error;

    console.log('☁️ Grocery data saved to Supabase:', {
      items: validGroceryList.length,
      quantities: Object.keys(validItemQuantities).length,
      prices: Object.keys(validItemPrices).length
    });
    return true;
  } catch (error) {
    console.error('❌ Error saving grocery data to Supabase, falling back to localStorage:', error);
    const localGroceryData = {
      items: groceryList || [],
      item_prices: itemPrices || {},
      item_quantities: itemQuantities || {},
      item_aisles: itemAisles || {},
      remembered_prices: rememberedPrices || {},
      remembered_aisles: rememberedAisles || {},
      custom_aisles: customAisles || []
    };
    saveToLocalStorage('groceryData', localGroceryData);
    return false;
  }
}

async function loadGroceryDataFromCloud() {
  if (!isCloudStorageEnabled || !supabase) {
    console.log('📱 Cloud storage not available, loading from localStorage');
    return loadFromLocalStorage('groceryData', {
      items: [],
      item_prices: {},
      item_quantities: {},
      item_aisles: {},
      remembered_prices: {},
      remembered_aisles: {},
      custom_aisles: [
        'Produce', 'Dairy', 'Meat & Seafood', 'Bakery', 'Frozen Foods',
        'Pantry', 'Snacks', 'Beverages', 'Health & Beauty', 'Household'
      ]
    });
  }

  try {
    const { data, error } = await supabase.from('grocery_lists').select('*').order('updated_at', { ascending: false }).limit(1);

    if (error) throw error;

    if (data && data.length > 0) {
      const groceryData = data[0];
      const result = {
        items: groceryData.items || [],
        item_prices: groceryData.aisle_data?.item_prices || {},
        item_quantities: groceryData.aisle_data?.item_quantities || {},
        item_aisles: groceryData.aisle_data?.item_aisles || {},
        remembered_prices: groceryData.aisle_data?.remembered_prices || {},
        remembered_aisles: groceryData.aisle_data?.remembered_aisles || {},
        custom_aisles: groceryData.aisle_data?.custom_aisles || [
          'Produce', 'Dairy', 'Meat & Seafood', 'Bakery', 'Frozen Foods',
          'Pantry', 'Snacks', 'Beverages', 'Health & Beauty', 'Household'
        ]
      };

      console.log('☁️ Grocery data loaded from Supabase');
      return result;
    } else {
      console.log('☁️ No grocery data found in Supabase, using defaults');
      return {
        items: [],
        item_prices: {},
        item_quantities: {},
        item_aisles: {},
        remembered_prices: {},
        remembered_aisles: {},
        custom_aisles: [
          'Produce', 'Dairy', 'Meat & Seafood', 'Bakery', 'Frozen Foods',
          'Pantry', 'Snacks', 'Beverages', 'Health & Beauty', 'Household'
        ]
      };
    }
  } catch (error) {
    console.error('❌ Error loading grocery data from Supabase, falling back to localStorage:', error);
    return loadFromLocalStorage('groceryData', {
      items: [],
      item_prices: {},
      item_quantities: {},
      item_aisles: {},
      remembered_prices: {},
      remembered_aisles: {},
      custom_aisles: [
        'Produce', 'Dairy', 'Meat & Seafood', 'Bakery', 'Frozen Foods',
        'Pantry', 'Snacks', 'Beverages', 'Health & Beauty', 'Household'
      ]
    });
  }
}

// Helper function to format meals
function formatMeals(meals) {
  return meals.map(meal => {
    if (typeof meal === 'string') {
      return { name: meal, ingredients: [], isCustom: true };
    }
    const formatted = Object.assign({}, meal, {
      name: meal.name || 'Unnamed Meal',
      ingredients: meal.ingredients || [],
      isCustom: true
    });
    if (!formatted.steps) formatted.steps = meal.instructions || ['Cooking instructions not provided'];
    if (!formatted.cook_time) formatted.cook_time = meal.cookingTime || 'Not specified';
    if (!formatted.dietary_filters) formatted.dietary_filters = [];
    return formatted;
  });
}

// Week Plan / Generated Meal Plan Functions
// Save week plan to Supabase
async function saveWeekPlanToSupabase(meals, title) {
  if (!isCloudStorageEnabled || !supabase) {
    console.log('📱 Cloud storage not available for meal plan, using localStorage');
    localStorage.setItem('lastGeneratedMeals', JSON.stringify(meals));
    localStorage.setItem('lastGenerationTitle', title);
    localStorage.setItem('lastGenerationType', meals.length === 1 ? 'single' : 'week');
    return;
  }

  try {
    // Save to localStorage as backup
    localStorage.setItem('lastGeneratedMeals', JSON.stringify(meals));
    localStorage.setItem('lastGenerationTitle', title);
    localStorage.setItem('lastGenerationType', meals.length === 1 ? 'single' : 'week');

    // Clear existing meal plans first
    await supabase.from('meal_plans').delete().neq('id', 0);

    // Save new meal plan to the correct table
    const { error } = await supabase.from('meal_plans').insert([{
      meals: JSON.stringify(meals),
      title: title,
      plan_type: meals.length === 1 ? 'single' : 'week'
    }]);

    if (error) {
      console.error('❌ Error saving meal plan:', error);
      return;
    }

    console.log('☁️ Meal plan saved to Supabase');
  } catch (error) {
    console.error('❌ Error saving meal plan:', error);
  }
}

// Load week plan from Supabase
async function loadWeekPlanFromSupabase() {
  // Always check localStorage first for immediate loading
  const savedMeals = localStorage.getItem('lastGeneratedMeals');
  const savedTitle = localStorage.getItem('lastGenerationTitle');
  const savedType = localStorage.getItem('lastGenerationType');

  let localMealPlan = null;
  if (savedMeals) {
    try {
      const meals = JSON.parse(savedMeals);
      if (meals && meals.length > 0) {
        localMealPlan = {
          meals: meals,
          title: savedTitle || "🍽️ Your Saved Meal Plan",
          type: savedType || (meals.length === 1 ? 'single' : 'week')
        };
      }
    } catch (e) {
      console.error('❌ Error parsing saved meal plan from localStorage:', e);
    }
  }

  if (!isCloudStorageEnabled || !supabase) {
    console.log('📱 Cloud storage not available for meal plan, using localStorage');
    return localMealPlan;
  }

  try {
    const { data, error } = await supabase
      .from('meal_plans')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1);

    if (error) {
      console.error('❌ Error loading meal plan:', error);
      return localMealPlan;
    }

    if (data && data.length > 0) {
      const mealPlan = data[0];
      let meals;
      
      try {
        meals = typeof mealPlan.meals === 'string' ? JSON.parse(mealPlan.meals) : mealPlan.meals;
      } catch (e) {
        console.error('❌ Error parsing meal plan meals:', e);
        return localMealPlan;
      }

      if (meals && meals.length > 0) {
        console.log('☁️ Meal plan loaded from Supabase');
        
        const cloudMealPlan = {
          meals: meals,
          title: mealPlan.title || "🍽️ Your Saved Meal Plan",
          type: mealPlan.plan_type || (meals.length === 1 ? 'single' : 'week')
        };
        
        // Update localStorage with cloud data
        try {
          localStorage.setItem('lastGeneratedMeals', JSON.stringify(meals));
          localStorage.setItem('lastGenerationTitle', cloudMealPlan.title);
          localStorage.setItem('lastGenerationType', cloudMealPlan.type);
        } catch (e) {
          console.warn('⚠️ Could not update localStorage with cloud meal plan:', e);
        }
        
        return cloudMealPlan;
      }
    }

    console.log('📱 No meal plan found in cloud storage, using localStorage');
    return localMealPlan;
  } catch (error) {
    console.error('❌ Error loading meal plan:', error);
    return localMealPlan;
  }
}

// Individual Grocery Item Functions
async function addGroceryItemToCloud(itemName, quantity, price, aisle) {
  // This function is called when items are added, but we batch save everything
  // through saveGroceryDataToCloud, so we'll just trigger a save
  setTimeout(async () => {
    await saveGroceryDataToCloud();
  }, 100);
}

async function updateGroceryItemInCloud(itemName, updates) {
  // This function is called when items are updated, but we batch save everything
  // through saveGroceryDataToCloud, so we'll just trigger a save
  setTimeout(async () => {
    await saveGroceryDataToCloud();
  }, 100);
}

async function deleteGroceryItemFromCloud(itemName) {
  // This function is called when items are deleted, but we batch save everything
  // through saveGroceryDataToCloud, so we'll just trigger a save
  setTimeout(async () => {
    await saveGroceryDataToCloud();
  }, 100);
}

async function checkOffGroceryItemInCloud(itemName) {
  // This function is called when items are checked off, but we batch save everything
  // through saveGroceryDataToCloud, so we'll just trigger a save
  setTimeout(async () => {
    await saveGroceryDataToCloud();
  }, 100);
}

// Export functions for use in main script
window.saveCustomMealsToCloud = saveCustomMealsToCloud;
window.loadCustomMealsFromCloud = loadCustomMealsFromCloud;
window.saveGroceryDataToCloud = saveGroceryDataToCloud;
window.loadGroceryDataFromCloud = loadGroceryDataFromCloud;
window.saveWeekPlanToSupabase = saveWeekPlanToSupabase;
window.loadWeekPlanFromSupabase = loadWeekPlanFromSupabase;
window.addGroceryItemToCloud = addGroceryItemToCloud;
window.updateGroceryItemInCloud = updateGroceryItemInCloud;
window.deleteGroceryItemFromCloud = deleteGroceryItemFromCloud;
window.checkOffGroceryItemInCloud = checkOffGroceryItemInCloud;

// Supabase configuration ready