// ===== UTILITY FUNCTIONS =====
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// ===== GLOBAL VARIABLES =====
let meals = [];
let customMeals = [];
let groceryList = [];
let itemPrices = {};
let itemQuantities = {};
let itemAisles = {};
let itemSources = {}; // Track which meals generated each grocery item: {itemName: [{id, name}, ...]}
let rememberedPrices = {};
let rememberedAisles = {};
let currentPriceItem = null;
let currentAisleItem = null;
let customAisles = [];
let currentEditMeal = null;
let currentEditMealIndex = null;
let currentEditMealIsCustom = false;
let currentTheme = 'pink';
let mealFavourites = JSON.parse(localStorage.getItem('mealFavourites') || '{}');

function saveMealFavourites() {
  localStorage.setItem('mealFavourites', JSON.stringify(mealFavourites));
}

// ===== QUICK ADD MEMORY =====
// Tracks user-added items for personalized Quick Add suggestions
let quickAddMemory = {};
const QUICK_ADD_MEMORY_KEY = 'quickAddMemory';
const MAX_QUICK_ADD_MEMORY_ITEMS = 50;
const DEFAULT_QUICK_ADD_ITEMS = ['Milk', 'Bread', 'Eggs', 'Bananas', 'Chicken', 'Cheese', 'Apples', 'Potatoes', 'Onions', 'Tomatoes', 'Rice', 'Pasta'];

// Track selected quick add items for multi-select behavior
let selectedQuickAddItems = new Set();

// ===== COMMON PANTRY ITEMS EXCLUSION =====
// Items to exclude when generating grocery list from Planner (if user opts in)
const COMMON_PANTRY_ITEMS = [
  'salt', 'black pepper', 'paprika', 'ground cumin', 'ground coriander', 
  'garlic powder', 'onion powder', 'chilli flakes', 'chili flakes',
  'olive oil', 'vegetable oil', 'soy sauce', 'white vinegar', 
  'apple cider vinegar', 'balsamic vinegar',
  'sugar', 'brown sugar', 'flour', 'baking powder', 'baking soda',
  'butter', 'milk',
  'stock cubes', 'stock powder', 'chicken stock', 'beef stock', 'vegetable stock',
  'rice', 'pasta',
  'ketchup', 'mustard', 'honey'
];

// Preference key for localStorage
const EXCLUDE_PANTRY_PREF_KEY = 'excludeCommonPantryItems';

// Store excluded items from most recent grocery generation
let lastExcludedItems = [];
const EXCLUDED_ITEMS_KEY = 'lastExcludedGroceryItems';

// ===== SMART PLANNER - PERISHABILITY SCORING =====
const SMART_PLANNER_PREF_KEY = 'smartPlannerEnabled';

const PERISHABLE_INGREDIENTS = {
  HIGH: [
    'fresh fish', 'seafood', 'salmon', 'tuna', 'prawns', 'shrimp', 'mussels', 'clams', 'oysters', 'crab', 'lobster', 'scallops', 'squid', 'octopus', 'cod', 'snapper', 'barramundi', 'trout',
    'coriander', 'parsley', 'basil', 'dill', 'mint', 'cilantro', 'chives', 'tarragon', 'fresh herbs',
    'spinach', 'rocket', 'lettuce', 'arugula', 'kale', 'chard', 'watercress', 'leafy greens', 'mixed greens', 'salad leaves', 'mesclun', 'baby spinach',
    'spring onion', 'green onion', 'scallion', 'shallot',
    'fresh mushrooms', 'mushrooms', 'shiitake', 'oyster mushrooms', 'enoki', 'portobello',
    'avocado', 'avocados',
    'mince', 'ground beef', 'ground pork', 'ground chicken', 'ground turkey', 'beef mince', 'pork mince', 'chicken mince', 'lamb mince',
    'raw chicken', 'raw poultry', 'chicken breast', 'chicken thigh', 'chicken drumstick', 'chicken wing'
  ],
  MEDIUM: [
    'beef', 'pork', 'lamb', 'veal', 'steak', 'chops', 'roast', 'tenderloin', 'ribs', 'brisket',
    'fresh vegetables', 'broccoli', 'cauliflower', 'zucchini', 'eggplant', 'capsicum', 'bell pepper', 'tomato', 'cucumber', 'celery', 'asparagus', 'green beans', 'snow peas', 'sugar snap peas',
    'berries', 'strawberries', 'blueberries', 'raspberries', 'blackberries',
    'soft fruits', 'peaches', 'nectarines', 'plums', 'grapes', 'cherries', 'mango', 'papaya', 'kiwi', 'banana', 'bananas'
  ],
  LOW: [
    'frozen', 'canned', 'dried', 'tinned',
    'pasta', 'rice', 'beans', 'lentils', 'chickpeas', 'quinoa', 'couscous', 'noodles',
    'flour', 'sugar', 'salt', 'oil', 'vinegar', 'soy sauce',
    'nuts', 'almonds', 'walnuts', 'cashews', 'peanuts',
    'canned tomatoes', 'canned beans', 'canned tuna', 'canned salmon',
    'frozen vegetables', 'frozen peas', 'frozen corn', 'frozen berries'
  ]
};

function getSmartPlannerPreference() {
  return localStorage.getItem(SMART_PLANNER_PREF_KEY) !== 'false';
}

function setSmartPlannerPreference(enabled) {
  localStorage.setItem(SMART_PLANNER_PREF_KEY, String(enabled));
}

function calculateMealPerishabilityScore(mealName) {
  if (!mealName) return 2;
  
  let ingredients = [];
  
  // Check presetMeals - these are objects with {name, description, ingredients}
  if (presetMeals && presetMeals[mealName] && presetMeals[mealName].ingredients) {
    ingredients = presetMeals[mealName].ingredients;
  } else {
    // Check customMeals - array of meal objects
    const customMeal = customMeals.find(m => m && m.name === mealName);
    if (customMeal && customMeal.ingredients) {
      ingredients = customMeal.ingredients;
    }
  }
  
  if (!ingredients || ingredients.length === 0) {
    return 2;
  }
  
  let highestScore = 1;
  
  for (const ingredient of ingredients) {
    const ingredientName = (typeof ingredient === 'string') 
      ? ingredient.toLowerCase() 
      : (ingredient && ingredient.name ? ingredient.name.toLowerCase() : '');
    
    if (!ingredientName) continue;
    
    for (const highItem of PERISHABLE_INGREDIENTS.HIGH) {
      if (ingredientName.includes(highItem.toLowerCase())) {
        return 3;
      }
    }
    
    for (const medItem of PERISHABLE_INGREDIENTS.MEDIUM) {
      if (ingredientName.includes(medItem.toLowerCase())) {
        highestScore = Math.max(highestScore, 2);
      }
    }
  }
  
  return highestScore;
}

function loadExcludedItems() {
  try {
    const stored = localStorage.getItem(EXCLUDED_ITEMS_KEY);
    lastExcludedItems = stored ? JSON.parse(stored) : [];
  } catch (e) {
    lastExcludedItems = [];
  }
}

function saveExcludedItems() {
  try {
    localStorage.setItem(EXCLUDED_ITEMS_KEY, JSON.stringify(lastExcludedItems));
  } catch (e) {
    console.error('Failed to save excluded items:', e);
  }
}

function clearExcludedItems() {
  lastExcludedItems = [];
  localStorage.removeItem(EXCLUDED_ITEMS_KEY);
  updateExcludedItemsUI();
}

// ===== EXCLUDED ITEMS REVIEW UI =====
function updateExcludedItemsUI() {
  const grocerySection = document.getElementById('grocery-section');
  if (!grocerySection) return;
  
  // Remove existing message if present
  const existingMessage = document.getElementById('excluded-items-message');
  if (existingMessage) existingMessage.remove();
  
  // Only show if there are excluded items
  if (!lastExcludedItems || lastExcludedItems.length === 0) return;
  
  // Create the inline message
  const message = document.createElement('div');
  message.id = 'excluded-items-message';
  message.style.cssText = `
    text-align: center;
    padding: 10px 16px;
    margin-bottom: 12px;
    color: #888888;
    font-size: 13px;
  `;
  message.innerHTML = `
    Common items excluded · <span id="review-excluded-link" style="color: #F7941D; cursor: pointer; text-decoration: underline;">Review</span>
  `;
  
  // Insert after the section header
  const sectionContent = grocerySection.querySelector('.section-content');
  const groceryList = document.getElementById('grocery-list');
  if (sectionContent && groceryList) {
    sectionContent.insertBefore(message, groceryList);
  }
  
  // Add click handler
  document.getElementById('review-excluded-link')?.addEventListener('click', showExcludedItemsSheet);
}

function showExcludedItemsSheet() {
  const existingSheet = document.getElementById('excluded-items-sheet');
  if (existingSheet) existingSheet.remove();
  
  const existingOverlay = document.getElementById('excluded-items-overlay');
  if (existingOverlay) existingOverlay.remove();
  
  // Create overlay
  const overlay = document.createElement('div');
  overlay.id = 'excluded-items-overlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.4);
    z-index: 9998;
  `;
  overlay.addEventListener('click', closeExcludedItemsSheet);
  document.body.appendChild(overlay);
  
  // Create bottom sheet
  const sheet = document.createElement('div');
  sheet.id = 'excluded-items-sheet';
  sheet.style.cssText = `
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    background: white;
    border-radius: 20px 20px 0 0;
    padding: 20px 16px 32px 16px;
    z-index: 9999;
    max-height: 60vh;
    overflow-y: auto;
    transform: translateY(100%);
    transition: transform 0.3s ease;
  `;
  
  // Build items list
  const itemsHtml = lastExcludedItems.map((item, index) => `
    <div id="excluded-item-${index}" class="excluded-item-row">
      <span class="excluded-item-name">${item.name}</span>
      <button class="excluded-item-add-btn" onclick="addExcludedItem(${index})">Add</button>
    </div>
  `).join('');
  
  sheet.innerHTML = `
    <div style="width: 40px; height: 4px; background: #DDDDDD; border-radius: 2px; margin: 0 auto 12px auto;"></div>
    <h3 style="color: #2D2D2D; font-size: 17px; font-weight: 600; text-align: center; margin-bottom: 12px;">Excluded Items</h3>
    <div id="excluded-items-list">
      ${itemsHtml}
    </div>
    <div style="display: flex; justify-content: center; margin-top: 20px;">
      <button id="add-all-excluded-btn" onclick="addAllExcludedItems()">Add all</button>
    </div>
  `;
  
  document.body.appendChild(sheet);
  
  // Animate in
  requestAnimationFrame(() => {
    sheet.style.transform = 'translateY(0)';
  });
}

function closeExcludedItemsSheet() {
  const sheet = document.getElementById('excluded-items-sheet');
  const overlay = document.getElementById('excluded-items-overlay');
  
  if (sheet) {
    sheet.style.transform = 'translateY(100%)';
    setTimeout(() => sheet.remove(), 300);
  }
  if (overlay) {
    overlay.style.opacity = '0';
    setTimeout(() => overlay.remove(), 300);
  }
}

function addExcludedItem(index) {
  if (index < 0 || index >= lastExcludedItems.length) return;
  
  const item = lastExcludedItems[index];
  
  // Add to grocery list
  addToGroceryList(item.name);
  
  // Remove from excluded items
  lastExcludedItems.splice(index, 1);
  saveExcludedItems();
  
  // Animate removal of the item row
  const itemRow = document.getElementById(`excluded-item-${index}`);
  if (itemRow) {
    itemRow.classList.add('removing');
  }
  
  // If no more items, close the sheet and update UI
  if (lastExcludedItems.length === 0) {
    setTimeout(() => {
      closeExcludedItemsSheet();
      updateExcludedItemsUI();
    }, 250);
  } else {
    // Re-render the sheet to fix indices after animation
    setTimeout(() => {
      const sheet = document.getElementById('excluded-items-sheet');
      if (sheet) {
        const itemsHtml = lastExcludedItems.map((item, idx) => `
          <div id="excluded-item-${idx}" class="excluded-item-row">
            <span class="excluded-item-name">${item.name}</span>
            <button class="excluded-item-add-btn" onclick="addExcludedItem(${idx})">Add</button>
          </div>
        `).join('');
        const listContainer = document.getElementById('excluded-items-list');
        if (listContainer) listContainer.innerHTML = itemsHtml;
      }
    }, 250);
  }
  
  // Save and re-render grocery list
  saveData();
  renderGroceryList();
}

function addAllExcludedItems() {
  if (!lastExcludedItems || lastExcludedItems.length === 0) return;
  
  // Add all items to grocery list
  lastExcludedItems.forEach(item => {
    addToGroceryList(item.name);
  });
  
  // Clear excluded items
  lastExcludedItems = [];
  saveExcludedItems();
  
  // Close sheet and update UI
  closeExcludedItemsSheet();
  updateExcludedItemsUI();
  
  // Save and re-render grocery list
  saveData();
  renderGroceryList();
}

// Expose functions globally
window.addExcludedItem = addExcludedItem;
window.addAllExcludedItems = addAllExcludedItems;

function shouldExcludePantryItem(ingredientName) {
  if (!ingredientName) return false;
  const normalized = ingredientName.toLowerCase().trim();
  return COMMON_PANTRY_ITEMS.some(item => {
    // Exact match or ingredient contains the pantry item as a standalone word
    if (normalized === item) return true;
    // Check if the normalized name is just the pantry item (e.g., "Salt" matches "salt")
    if (normalized === item) return true;
    // Check for common variations like "sea salt" matching "salt"
    const words = normalized.split(/\s+/);
    return words.includes(item) || normalized.startsWith(item + ' ') || normalized.endsWith(' ' + item);
  });
}

function getExcludePantryPreference() {
  try {
    const stored = localStorage.getItem(EXCLUDE_PANTRY_PREF_KEY);
    // Default to true (ON) if not set
    return stored === null ? true : stored === 'true';
  } catch (e) {
    return true;
  }
}

function setExcludePantryPreference(value) {
  try {
    localStorage.setItem(EXCLUDE_PANTRY_PREF_KEY, String(value));
  } catch (e) {
    console.error('Failed to save pantry exclusion preference:', e);
  }
}

function loadQuickAddMemory() {
  try {
    const stored = localStorage.getItem(QUICK_ADD_MEMORY_KEY);
    const rawMemory = stored ? JSON.parse(stored) : {};
    
    // Migrate and deduplicate legacy data by normalizing keys
    const normalizedMemory = {};
    let needsSave = false;
    
    for (const [key, data] of Object.entries(rawMemory)) {
      // Normalize the key using the same logic as trackQuickAddItem
      const { groceryName } = normalizeIngredientName(data.displayName || key);
      const normalizedKey = groceryName.toLowerCase();
      
      // Check if the key changed (needs migration)
      if (normalizedKey !== key) {
        needsSave = true;
      }
      
      if (normalizedMemory[normalizedKey]) {
        // Merge duplicate: sum counts, keep latest timestamp and displayName
        normalizedMemory[normalizedKey].count += data.count || 0;
        if ((data.lastAddedAt || 0) > (normalizedMemory[normalizedKey].lastAddedAt || 0)) {
          normalizedMemory[normalizedKey].lastAddedAt = data.lastAddedAt;
          normalizedMemory[normalizedKey].displayName = groceryName;
        }
        needsSave = true;
      } else {
        normalizedMemory[normalizedKey] = {
          displayName: groceryName,
          count: data.count || 0,
          lastAddedAt: data.lastAddedAt || 0
        };
      }
    }
    
    quickAddMemory = normalizedMemory;
    
    // Save if we migrated or merged anything
    if (needsSave) {
      saveQuickAddMemory();
      console.log('Quick add memory migrated and deduplicated');
    }
  } catch (e) {
    console.error('Failed to load quick add memory:', e);
    quickAddMemory = {};
  }
}

function saveQuickAddMemory() {
  try {
    const entries = Object.entries(quickAddMemory);
    if (entries.length > MAX_QUICK_ADD_MEMORY_ITEMS) {
      entries.sort((a, b) => {
        const scoreA = a[1].count * (1 + (a[1].lastAddedAt || 0) / Date.now());
        const scoreB = b[1].count * (1 + (b[1].lastAddedAt || 0) / Date.now());
        return scoreB - scoreA;
      });
      quickAddMemory = Object.fromEntries(entries.slice(0, MAX_QUICK_ADD_MEMORY_ITEMS));
    }
    localStorage.setItem(QUICK_ADD_MEMORY_KEY, JSON.stringify(quickAddMemory));
  } catch (e) {
    console.error('Failed to save quick add memory:', e);
  }
}

function trackQuickAddItem(itemName) {
  if (!itemName || typeof itemName !== 'string') return;
  
  const { groceryName } = normalizeIngredientName(itemName);
  const normalizedKey = groceryName.toLowerCase();
  
  if (!normalizedKey) return;
  
  if (!quickAddMemory[normalizedKey]) {
    quickAddMemory[normalizedKey] = { displayName: groceryName, count: 0, lastAddedAt: 0 };
  }
  quickAddMemory[normalizedKey].count++;
  quickAddMemory[normalizedKey].lastAddedAt = Date.now();
  quickAddMemory[normalizedKey].displayName = groceryName;
  
  saveQuickAddMemory();
  renderQuickAddButtons();
}

function getPersonalizedQuickAddItems() {
  const result = [];
  const usedKeys = new Set();
  
  const sortedMemory = Object.entries(quickAddMemory)
    .map(([key, data]) => ({
      key,
      displayName: data.displayName,
      score: data.count + (data.lastAddedAt ? data.lastAddedAt / (Date.now() * 1000) : 0)
    }))
    .sort((a, b) => b.score - a.score);
  
  for (const item of sortedMemory) {
    if (result.length >= 12) break;
    result.push(item.displayName);
    usedKeys.add(item.key);
  }
  
  for (const defaultItem of DEFAULT_QUICK_ADD_ITEMS) {
    if (result.length >= 12) break;
    const { groceryName } = normalizeIngredientName(defaultItem);
    const normalizedKey = groceryName.toLowerCase();
    if (!usedKeys.has(normalizedKey)) {
      result.push(defaultItem);
      usedKeys.add(normalizedKey);
    }
  }
  
  return result;
}

function renderQuickAddButtons() {
  const container = document.getElementById('grocery-quick-items');
  if (!container) return;
  
  const items = getPersonalizedQuickAddItems();
  
  container.innerHTML = items.map(item => {
    const isSelected = selectedQuickAddItems.has(item);
    return `<button class="grocery-quick-btn${isSelected ? ' selected' : ''}" onmousedown="event.preventDefault()" ontouchend="event.preventDefault(); event.stopPropagation(); window.toggleQuickAddSelection('${item.replace(/'/g, "\\'")}')" onclick="event.stopPropagation(); window.toggleQuickAddSelection('${item.replace(/'/g, "\\'")}')">${item}</button>`;
  }).join('');
}

function toggleQuickAddSelection(itemName) {
  if (selectedQuickAddItems.has(itemName)) {
    selectedQuickAddItems.delete(itemName);
  } else {
    selectedQuickAddItems.add(itemName);
  }
  renderQuickAddButtons();
  updateInlineAddState();
}

function clearQuickAddSelections() {
  selectedQuickAddItems.clear();
  renderQuickAddButtons();
}

function updateInlineAddState() {
  const input = document.getElementById('grocery-quick-input');
  const addBtn = document.getElementById('grocery-inline-add');
  if (!addBtn) return;
  const hasText = input && input.value.trim().length > 0;
  const hasSelections = selectedQuickAddItems.size > 0;
  if (hasText || hasSelections) {
    addBtn.classList.remove('disabled');
    addBtn.disabled = false;
  } else {
    addBtn.classList.add('disabled');
    addBtn.disabled = true;
  }
}

function showInlineAddSuccess() {
  const wrapper = document.querySelector('.grocery-input-field-wrapper');
  if (!wrapper) return;
  const existing = wrapper.querySelector('.inline-add-check');
  if (existing) existing.remove();
  const check = document.createElement('span');
  check.className = 'inline-add-check';
  check.innerHTML = '&#10003;';
  wrapper.appendChild(check);
  requestAnimationFrame(function() {
    check.classList.add('show');
  });
  setTimeout(function() {
    check.classList.remove('show');
    setTimeout(function() { check.remove(); }, 300);
  }, 800);
}

window.updateInlineAddState = updateInlineAddState;
window.toggleQuickAddSelection = toggleQuickAddSelection;

// ===== INGREDIENT NAME NORMALIZATION =====
// Normalizes ingredient names for consistent grocery list merging

// Extract embedded quantity/unit from ingredient string FIRST
// Returns: { quantity, unit, cleanName }
function extractEmbeddedQuantity(str) {
  if (!str || typeof str !== 'string') {
    return { quantity: null, unit: null, cleanName: str || '' };
  }
  
  let text = str.trim();
  
  // Unicode fraction to decimal mapping
  const unicodeFractions = { '½': 0.5, '⅓': 0.33, '⅔': 0.67, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
  
  // STEP 1: Handle mixed fractions FIRST (before any other processing)
  // Pattern for "1 1/2", "2 3/4" etc - whole number + space + ASCII fraction
  const mixedAsciiMatch = text.match(/^(\d+)\s+(\d+)\/(\d+)(.*)$/);
  if (mixedAsciiMatch) {
    const whole = parseInt(mixedAsciiMatch[1], 10);
    const num = parseInt(mixedAsciiMatch[2], 10);
    const denom = parseInt(mixedAsciiMatch[3], 10);
    const rest = mixedAsciiMatch[4].trim();
    const mixedValue = whole + (num / denom);
    text = mixedValue + ' ' + rest;
  }
  
  // Pattern for "1½", "2¼" etc - whole number + unicode fraction (no space)
  const mixedUnicodeMatch = text.match(/^(\d+)([½⅓⅔¼¾⅛⅜⅝⅞])(.*)$/);
  if (mixedUnicodeMatch) {
    const whole = parseInt(mixedUnicodeMatch[1], 10);
    const fracValue = unicodeFractions[mixedUnicodeMatch[2]] || 0;
    const rest = mixedUnicodeMatch[3].trim();
    const mixedValue = whole + fracValue;
    text = mixedValue + ' ' + rest;
  }
  
  // Pattern for "1 ½", "2 ¼" etc - whole number + space + unicode fraction
  const mixedUnicodeSpaceMatch = text.match(/^(\d+)\s+([½⅓⅔¼¾⅛⅜⅝⅞])(.*)$/);
  if (mixedUnicodeSpaceMatch) {
    const whole = parseInt(mixedUnicodeSpaceMatch[1], 10);
    const fracValue = unicodeFractions[mixedUnicodeSpaceMatch[2]] || 0;
    const rest = mixedUnicodeSpaceMatch[3].trim();
    const mixedValue = whole + fracValue;
    text = mixedValue + ' ' + rest;
  }
  
  // STEP 2: Handle standalone unicode fractions (no whole number)
  const standaloneUnicodeMatch = text.match(/^([½⅓⅔¼¾⅛⅜⅝⅞])(.*)$/);
  if (standaloneUnicodeMatch) {
    const fracValue = unicodeFractions[standaloneUnicodeMatch[1]] || 0;
    const rest = standaloneUnicodeMatch[2].trim();
    text = fracValue + ' ' + rest;
  }
  
  // STEP 3: Handle standalone ASCII fractions like "1/2 cup"
  const standaloneAsciiMatch = text.match(/^(\d+)\/(\d+)(.*)$/);
  if (standaloneAsciiMatch) {
    const num = parseInt(standaloneAsciiMatch[1], 10);
    const denom = parseInt(standaloneAsciiMatch[2], 10);
    const rest = standaloneAsciiMatch[3].trim();
    const fracValue = num / denom;
    text = fracValue + ' ' + rest;
  }
  
  // Valid units for extraction
  const unitPattern = '(?:g|gram|grams|kg|kilogram|kilograms|ml|milliliter|milliliters|l|liter|liters|litre|litres|oz|ounce|ounces|lb|lbs|pound|pounds|cup|cups|tbsp|tablespoon|tablespoons|tsp|teaspoon|teaspoons|piece|pieces|pcs|pc|bunch|bunches|head|heads|can|cans|bottle|bottles|jar|jars|pack|packs|packet|packets|slice|slices|clove|cloves|stalk|stalks|sprig|sprigs|fillet|fillets|breast|breasts|thigh|thighs)';
  
  // Pattern 1: "600g chicken" or "2tbsp oil" (no space between number and unit)
  let match = text.match(new RegExp(`^([\\d.]+)\\s*(${unitPattern})\\s+(.+)$`, 'i'));
  if (match) {
    return {
      quantity: parseFloat(match[1]) || null,
      unit: match[2].toLowerCase(),
      cleanName: match[3].trim()
    };
  }
  
  // Pattern 2: "600 g chicken" or "2 tbsp oil" (space between number and unit)
  match = text.match(new RegExp(`^([\\d.]+)\\s+(${unitPattern})\\s+(.+)$`, 'i'));
  if (match) {
    return {
      quantity: parseFloat(match[1]) || null,
      unit: match[2].toLowerCase(),
      cleanName: match[3].trim()
    };
  }
  
  // Pattern 3: Just number at start without unit "2 eggs" or "3 carrots"
  match = text.match(/^([\d.]+)\s+(.+)$/);
  if (match) {
    // Only extract if remaining text looks like an ingredient (not a unit we missed)
    const remaining = match[2].trim();
    const startsWithUnit = new RegExp(`^${unitPattern}\\b`, 'i').test(remaining);
    if (!startsWithUnit) {
      return {
        quantity: parseFloat(match[1]) || null,
        unit: null,
        cleanName: remaining
      };
    }
  }
  
  // No embedded quantity found
  return { quantity: null, unit: null, cleanName: text };
}

// ===== GLOBAL CANONICALIZATION CONFIGURATION =====
// These are GENERIC rules that apply to ALL ingredients following the pattern

// SPELLING NORMALIZATION: Variant spellings → canonical form
const SPELLING_CANONICALIZATION = {
  'yoghurt': 'yogurt',
  'greek yoghurt': 'greek yogurt',
  'chilli': 'chili',
  'chillies': 'chilies',
  'courgette': 'zucchini',
  'courgettes': 'zucchini',
  'aubergine': 'eggplant',
  'aubergines': 'eggplants',
  'spring onion': 'green onion',
  'spring onions': 'green onions',
  'scallion': 'green onion',
  'scallions': 'green onions',
  'cornflour': 'cornstarch',
  'corn flour': 'cornstarch',
  'bicarbonate of soda': 'baking soda',
  'bicarb': 'baking soda',
  'icing sugar': 'powdered sugar',
  'caster sugar': 'superfine sugar',
  'plain flour': 'all-purpose flour',
  'self raising flour': 'self-rising flour',
  'self-raising flour': 'self-rising flour',
  'mince': 'ground meat',
  'minced meat': 'ground meat',
  'prawn': 'shrimp',
  'prawns': 'shrimp',
  'rocket': 'arugula',
  'broth': 'stock',
  'chicken broth': 'chicken stock',
  'beef broth': 'beef stock',
  'vegetable broth': 'vegetable stock',
  'veggie broth': 'vegetable stock',
  'veggie stock': 'vegetable stock',
  'bone broth': 'stock',
  'egg yolk': 'egg',
  'egg yolks': 'egg',
  'egg white': 'egg',
  'egg whites': 'egg'
};

// GENERIC INTENSITY/QUALITY DESCRIPTORS: Always stripped (apply to ANY ingredient)
const INTENSITY_QUALITY_DESCRIPTORS = [
  'light', 'dark', 'mild', 'strong', 'intense', 'subtle',
  'regular', 'standard', 'normal', 'classic', 'traditional',
  'all-purpose', 'all purpose', 'multipurpose', 'multi-purpose',
  'pure', 'natural', 'artificial'
];

// GENERIC FAT/RICHNESS DESCRIPTORS: 
// NOTE: Fat levels (low-fat, whole, skim, 2%) are intentionally NOT stripped - they change the product
const FAT_RICHNESS_DESCRIPTORS = [
  // Only 'rich' is a generic descriptor that doesn't change product identity
  'rich'
];

// GENERIC QUALITY/GRADE DESCRIPTORS: Always stripped
const QUALITY_GRADE_DESCRIPTORS = [
  'extra-virgin', 'extra virgin', 'virgin', 'first cold pressed',
  'premium', 'gourmet', 'artisan', 'artisanal', 'homemade', 'home-made',
  'organic', 'conventional', 'free-range', 'free range', 'cage-free', 'cage free',
  'grass-fed', 'grass fed', 'pasture-raised', 'pasture raised',
  'wild-caught', 'wild caught', 'farm-raised', 'farm raised',
  'local', 'imported', 'domestic',
  'low-sodium', 'low sodium', 'reduced-sodium', 'reduced sodium',
  'no-salt-added', 'no salt added', 'unsalted'
];

// GENERIC SIZE DESCRIPTORS: Always stripped
// NOTE: "baby" is intentionally excluded - it changes the product (baby spinach, baby carrots, etc.)
const SIZE_DESCRIPTORS = [
  'extra-large', 'extra large', 'xl', 'jumbo',
  'large', 'medium', 'small', 'mini', 'tiny'
];

// GENERIC RIPENESS/FRESHNESS DESCRIPTORS: Always stripped
const RIPENESS_FRESHNESS_DESCRIPTORS = [
  'ripe', 'unripe', 'overripe', 'very ripe', 'just ripe',
  'firm', 'soft', 'tender', 'crisp', 'crunchy',
  'fresh', 'freshly'
];

// GENERIC PREPARATION DESCRIPTORS: Always stripped
const PREPARATION_DESCRIPTORS = [
  'raw', 'melted', 'softened',
  'blanched', 'roasted', 'toasted', 'fried', 'sauteed', 'sautéed',
  'grilled', 'baked', 'steamed', 'boiled', 'poached', 'boiling',
  'diced', 'chopped', 'minced', 'sliced', 'grated', 'crushed',
  'cubed', 'julienned', 'shredded', 'crumbled', 'mashed',
  'halved', 'quartered', 'roughly chopped', 'finely chopped',
  'finely minced', 'thinly sliced', 'thickly sliced', 'squeezed',
  'stem', 'stemmed', 'stems removed', 'de-stemmed', 'destemmed',
  'trimmed', 'ends trimmed', 'ends removed',
  'peeled', 'seeded', 'deseeded', 'cored', 'pitted',
  'rinsed', 'drained', 'thawed', 'washed',
  'zested', 'zest only', 'juiced', 'juice only', 'flesh',
  'beaten', 'whisked', 'room temperature', 'cold', 'warm', 'hot',
  'at room temperature', 'room temp',
  'cracked', 'freshly cracked', 'freshly ground', 'coarse', 'coarsely', 'fine', 'finely',
  'ground', 'divided', 'separated', 'packed', 'loosely packed', 'firmly packed',
  'dehydrated', 'rehydrated', 'unsalted', 'salted', 'lightly salted'
];

// GENERIC COLOR DESCRIPTORS: Stripped for most ingredients
// (onions, peppers are handled by subtype collapsing, not here)
const COLOR_DESCRIPTORS = [
  'red', 'green', 'yellow', 'orange', 'white', 'brown', 'black', 'purple', 'golden'
];

// SUBTYPE FAMILIES: Variants that collapse to the same base ingredient
// Format: { base: 'canonical name', variants: ['modifier words to strip'] }
const SUBTYPE_FAMILIES = [
  { base: 'soy sauce', variants: ['light', 'dark', 'regular', 'all-purpose', 'all purpose', 'sweet', 'thick', 'thin'] },
  // NOTE: Onion colors (red, white, yellow) are intentionally NOT collapsed - they are different products
  { base: 'olive oil', variants: ['light', 'extra-virgin', 'extra virgin', 'virgin', 'pure', 'refined'] },
  // NOTE: Vinegar types (balsamic, white wine, red wine) are intentionally NOT collapsed - they are different products
  // NOTE: Sugar types (brown, white, raw) are intentionally NOT collapsed - they are different products
  // NOTE: Flour types (bread, cake, all-purpose) are intentionally NOT collapsed - they are different products
  { base: 'rice', variants: ['white'] },
  // NOTE: Brown rice, basmati, jasmine are intentionally NOT collapsed - they are different products
  // NOTE: Milk fat levels (whole, skim, 2%) are intentionally NOT collapsed - they are different products
  // NOTE: Cream types (heavy, sour, whipping) are intentionally NOT collapsed - they are different products
  // NOTE: Butter types (salted, unsalted) are intentionally NOT collapsed - they are different products
  // NOTE: Yogurt types (greek, regular) are intentionally NOT collapsed - they are different products
  { base: 'salt', variants: ['sea', 'kosher', 'table', 'fine', 'coarse', 'rock', 'iodized', 'flaky', 'flaked', 'flakes', 'himalayan', 'pink', 'celtic', 'maldon'] },
  { base: 'pepper', variants: ['black', 'white', 'ground', 'cracked', 'freshly ground', 'freshly cracked', 'whole', 'coarse', 'fine', 'crushed'] },
  { base: 'chicken', variants: ['free-range', 'organic', 'boneless', 'skinless', 'bone-in', 'skin-on'] },
  { base: 'beef', variants: ['lean', 'grass-fed', 'organic', 'prime', 'choice'] },
  { base: 'pork', variants: ['lean', 'organic', 'heritage'] },
  // NOTE: Bell pepper colors (red, green, yellow) are intentionally NOT collapsed - they are different products
  { base: 'chili flakes', variants: ['red', 'crushed', 'dried'] },
  { base: 'salad greens', variants: ['mixed', 'spring', 'mesclun'] },
  { base: 'tomato', variants: ['roma', 'plum', 'heirloom', 'vine', 'vine-ripened', 'beefsteak', 'campari', 'san marzano'] },
  { base: 'potato', variants: ['russet', 'yukon', 'yukon gold', 'red', 'fingerling', 'new', 'dutch cream', 'desiree', 'kipfler'] },
  { base: 'mushroom', variants: ['button', 'cremini', 'portobello', 'portabella', 'shiitake', 'oyster', 'enoki', 'king', 'swiss brown'] }
];

// DERIVED FORM PATTERNS: Generic patterns that extract base ingredient + quantity
// These handle "juice of 3 lemons" → {base: "lemon", qty: 3} (you need whole fruit)
// NOTE: "lemon juice" as a standalone name stays as "lemon juice" (bottled product)
// Only "juice of X" / "zest of X" forms convert to the whole fruit
const DERIVED_FORM_PATTERNS = [
  // "juice of X [ingredient]" → "[ingredient] juice" with quantity
  // e.g., "juice of 2 lemons" → "lemon juice" qty 2
  { pattern: /^juice\s+of\s+(\d+|half\s+a|half|one|two|three|four|five|six|a|an|½|1\/2|¼|1\/4|¾|3\/4)?\s*(.+)$/i, 
    extractQty: true, baseGroup: 2, suffix: ' juice' },
  // "zest of X [ingredient]" → "[ingredient] zest" with quantity
  // e.g., "zest of 1 lemon" → "lemon zest" qty 1
  { pattern: /^zest\s+of\s+(\d+|half\s+a|half|one|two|three|four|five|six|a|an|½|1\/2|¼|1\/4|¾|3\/4)?\s*(.+)$/i,
    extractQty: true, baseGroup: 2, suffix: ' zest' },
  // "flesh of X [ingredient]" → "[ingredient]" with quantity (flesh is the fruit itself)
  { pattern: /^flesh\s+of\s+(\d+|half\s+a|half|one|two|three|four|five|six|a|an|½|1\/2|¼|1\/4|¾|3\/4)?\s*(.+)$/i,
    extractQty: true, baseGroup: 2, suffix: '' }
  // NOTE: "lemon juice" / "lemon zest" as standalone ingredient names stay as-is
  // (bottled products). Only "juice of X" / "zest of X" forms convert to whole fruit.
];

// Helper to parse word numbers to digits
function parseWordNumber(word) {
  if (!word) return 1;
  const lower = word.toLowerCase().trim();
  const wordMap = { 'a': 1, 'an': 1, 'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'half': 0.5, 'half a': 0.5, '½': 0.5, '1/2': 0.5, '¼': 0.25, '1/4': 0.25, '¾': 0.75, '3/4': 0.75 };
  return wordMap[lower] || parseFloat(word) || 1;
}

// Robust singularization helper for common ingredient plurals
function singularizeWord(word) {
  if (!word || word.length < 3) return word;
  const lower = word.toLowerCase();
  
  // Handle special cases first
  const irregulars = {
    'berries': 'berry', 'cherries': 'cherry', 'strawberries': 'strawberry',
    'raspberries': 'raspberry', 'blueberries': 'blueberry', 'cranberries': 'cranberry',
    'tomatoes': 'tomato', 'potatoes': 'potato', 'mangoes': 'mango', 'avocados': 'avocado',
    'leaves': 'leaf', 'halves': 'half', 'loaves': 'loaf', 'knives': 'knife'
  };
  if (irregulars[lower]) return irregulars[lower];
  
  // Handle -ies → -y (berries → berry already handled above as irregular)
  if (lower.endsWith('ies') && lower.length > 4) {
    return lower.slice(0, -3) + 'y';
  }
  
  // Handle -oes → -o (tomatoes → tomato already handled above)
  if (lower.endsWith('oes') && lower.length > 4) {
    return lower.slice(0, -2);
  }
  
  // Handle -es after s, x, z, ch, sh → remove es
  if (lower.endsWith('es') && lower.length > 3) {
    const beforeEs = lower.slice(0, -2);
    if (/[sxz]$|ch$|sh$/.test(beforeEs)) {
      return beforeEs;
    }
    // For other -es endings, just remove s (e.g., oranges → orange)
    return lower.slice(0, -1);
  }
  
  // Handle simple -s → remove s
  if (lower.endsWith('s') && !lower.endsWith('ss')) {
    return lower.slice(0, -1);
  }
  
  return lower;
}

// Apply derived form patterns to extract base ingredient and quantity
function applyDerivedFormPatterns(text) {
  const lowerText = text.toLowerCase().trim();
  
  for (const { pattern, extractQty, baseGroup, suffix = '' } of DERIVED_FORM_PATTERNS) {
    const match = lowerText.match(pattern);
    if (match) {
      let qty = 1;
      if (extractQty && match[1]) {
        qty = parseWordNumber(match[1].trim());
      }
      let base = match[baseGroup].trim();
      // Strip leading "a " from base when qty was "half a" (e.g., "half a lemon" → base "lemon")
      base = base.replace(/^a\s+/i, '');
      // Robustly singularize the base ingredient
      const singularBase = singularizeWord(base);
      // Append suffix (e.g., " juice" or " zest") to create final name
      const finalName = singularBase + suffix;
      return { base: finalName, derivedQuantity: qty, wasDerived: true };
    }
  }
  
  return { base: text, derivedQuantity: null, wasDerived: false };
}

// Apply spelling normalization
function applySpellingNormalization(text) {
  let normalized = text.toLowerCase();
  
  // Sort by length descending to match longer phrases first
  const sortedSpellings = Object.entries(SPELLING_CANONICALIZATION)
    .sort((a, b) => b[0].length - a[0].length);
  
  for (const [variant, canonical] of sortedSpellings) {
    const regex = new RegExp(`\\b${variant.replace(/-/g, '[-\\s]?')}\\b`, 'gi');
    normalized = normalized.replace(regex, canonical);
  }
  
  return normalized;
}

// Apply subtype family collapsing
function applySubtypeFamilyCollapsing(text) {
  let normalized = text.toLowerCase().trim();
  
  // Normalize hyphens to spaces for easier matching
  normalized = normalized.replace(/-/g, ' ');
  
  for (const { base, variants } of SUBTYPE_FAMILIES) {
    // Check if text contains the base ingredient
    const baseRegex = new RegExp(`\\b${base.replace(/[-\s]/g, '[-\\s]?')}s?\\b`, 'i');
    if (baseRegex.test(normalized)) {
      // Remove any variant modifiers
      for (const variant of variants) {
        // Match variant followed by space (e.g., "sea salt" → "salt")
        const variantRegex = new RegExp(`\\b${variant.replace(/-/g, '[-\\s]?')}\\s+`, 'gi');
        normalized = normalized.replace(variantRegex, '');
        // Also try variant after the base (e.g., "pepper black" edge case)
        const variantAfterRegex = new RegExp(`\\s+${variant.replace(/-/g, '[-\\s]?')}\\b`, 'gi');
        normalized = normalized.replace(variantAfterRegex, '');
      }
    }
  }
  
  return normalized.trim();
}

const DESCRIPTOR_PROTECTED_PHRASES = [
  'light coconut milk', 'light coconut cream'
];

// Strip all generic descriptors
function stripGenericDescriptors(text) {
  let normalized = text;
  const lowerText = normalized.toLowerCase();
  
  const protectedDescriptors = new Set();
  for (const phrase of DESCRIPTOR_PROTECTED_PHRASES) {
    if (lowerText.includes(phrase)) {
      const words = phrase.split(/\s+/);
      protectedDescriptors.add(words[0]);
    }
  }
  
  // Combine all descriptor categories
  const allDescriptors = [
    ...INTENSITY_QUALITY_DESCRIPTORS,
    ...FAT_RICHNESS_DESCRIPTORS,
    ...QUALITY_GRADE_DESCRIPTORS,
    ...SIZE_DESCRIPTORS,
    ...RIPENESS_FRESHNESS_DESCRIPTORS,
    ...PREPARATION_DESCRIPTORS
  ].filter(d => !protectedDescriptors.has(d.toLowerCase()));
  
  // Sort by length descending to match longer phrases first
  allDescriptors.sort((a, b) => b.length - a.length);
  
  for (const descriptor of allDescriptors) {
    const regex = new RegExp(`\\b${descriptor.replace(/-/g, '[-\\s]?')}\\b`, 'gi');
    normalized = normalized.replace(regex, ' ');
  }
  
  // Clean up multiple spaces
  return normalized.replace(/\s+/g, ' ').trim();
}

// Main normalization function
function normalizeIngredientName(name, options = {}) {
  if (!name || typeof name !== 'string') {
    return { displayName: name || '', groceryName: '', extractedQuantity: null, extractedUnit: null };
  }
  
  const displayName = name.trim();
  
  // ===== STEP 0: Extract embedded quantity/unit FIRST =====
  const { quantity: extractedQuantity, unit: extractedUnit, cleanName } = extractEmbeddedQuantity(displayName);
  
  // Start with lowercase, trimmed version of the clean name (quantity removed)
  let normalized = cleanName.toLowerCase().trim();
  
  // ===== STEP 1: Apply derived form patterns (juice of X lemons → lemon, qty X) =====
  let derivedQuantity = null;
  const derivedResult = applyDerivedFormPatterns(normalized);
  if (derivedResult.wasDerived) {
    normalized = derivedResult.base;
    derivedQuantity = derivedResult.derivedQuantity;
  }
  
  // ===== STEP 2: Strip "or" alternatives - keep only the first option =====
  // Handle patterns like "olive oil or ghee" → "olive oil"
  // Handle patterns like "olive or coconut oil" → "olive oil" (shared suffix)
  // Handle patterns like "curry powder or depending on preference" → "curry powder"
  const orMatch = normalized.match(/^(.+?)\s+or\s+(.+)$/i);
  if (orMatch) {
    const firstPart = orMatch[1].trim();
    const secondPart = orMatch[2].trim();
    const secondWords = secondPart.split(/\s+/);
    const firstWords = firstPart.split(/\s+/);
    if (secondWords.length > 1) {
      const lastWord = secondWords[secondWords.length - 1];
      const hasSharedSuffix = !firstWords.some(w => w.toLowerCase() === lastWord.toLowerCase());
      if (hasSharedSuffix) {
        normalized = firstPart + ' ' + lastWord;
      } else {
        normalized = firstPart;
      }
    } else {
      normalized = firstPart;
    }
  }
  
  // ===== STEP 2.5: Detect and preserve special quantity phrases =====
  // These should be shown as-is, not converted to numbers
  // Also strip these phrases from the name so we don't get "Taste Salt" etc.
  let specialQuantityText = null;
  const specialQuantityPatterns = [
    { pattern: /\bto\s+taste\b/i, text: '' },
    { pattern: /\bas\s+needed\b/i, text: 'as needed' },
    { pattern: /\bas\s+required\b/i, text: 'as needed' },
    { pattern: /\bas\s+desired\b/i, text: 'as needed' },
    { pattern: /\boptional\b/i, text: 'optional' },
    { pattern: /\bfor\s+garnish\b/i, text: 'for garnish' },
    { pattern: /\bto\s+garnish\b/i, text: 'for garnish' }
  ];
  
  for (const { pattern, text } of specialQuantityPatterns) {
    if (pattern.test(normalized)) {
      specialQuantityText = text;
      // Strip the special phrase from the normalized name immediately
      normalized = normalized.replace(pattern, ' ').trim();
      break;
    }
  }
  
  // Clean up any remaining "taste" at the start (from "to taste salt" edge case)
  normalized = normalized.replace(/^taste\s+/i, '').trim();
  
  // ===== STEP 3: Strip instruction/serving phrases =====
  const instructionPrefixes = [
    /^served?\s+with\s+/i, /^served?\s+alongside\s+/i, /^served?\s+/i, /^serving\s+/i,
    /^to\s+serve[:\s]+/i, /^for\s+serving[:\s]*/i,
    /^garnish\s+with\s+/i, /^garnished\s+with\s+/i, /^garnish\s+/i,
    /^topped\s+with\s+/i, /^top\s+with\s+/i,
    /^plus\s+extra\s+/i, /^and\s+more\s+/i,
    /^optional[:\s]+/i, /^optionally[:\s]+/i,
    /^to\s+finish[:\s]*/i, /^finish\s+with\s+/i,
    /^drizzle\s+with\s+/i, /^drizzled\s+with\s+/i,
    /^sprinkle\s+with\s+/i, /^sprinkled\s+with\s+/i, /^sprinkle\s+/i, /^sprinkled\s+/i,
    /^as\s+needed\s+/i, /^as\s+required\s+/i, /^as\s+desired\s+/i
  ];
  
  for (const prefix of instructionPrefixes) {
    normalized = normalized.replace(prefix, '');
  }
  
  const instructionSuffixes = [
    /\s+to\s+serve$/i, /\s+for\s+serving$/i,
    /\s+as\s+needed$/i, /\s+as\s+required$/i, /\s+as\s+desired$/i,
    /\s+to\s+taste$/i, /\s+to\s+finish$/i,
    /\s+optional$/i, /\s+\(optional\)$/i, /\s+if\s+desired$/i,
    /\s+for\s+garnish$/i, /\s+to\s+garnish$/i, /\s+garnish$/i,
    /\s+mixed\s+with\s+\w+$/i, /\s+for\s+mixing\s*\w*$/i,
    /\s+into\s+(ribbons|strips|pieces|cubes|chunks|wedges|slices)$/i
  ];
  
  for (const suffix of instructionSuffixes) {
    normalized = normalized.replace(suffix, '');
  }
  
  normalized = normalized.trim();
  
  // Strip trailing comma-separated descriptors like ", raw", ", cooked", ", sliced"
  normalized = normalized.replace(/,\s*(raw|cooked|uncooked|dried|fresh|frozen|thawed|sliced|diced|chopped|minced|peeled|grated|shredded|crushed|halved|melted|softened|roasted|toasted|grilled|baked|steamed|boiled)\s*$/gi, '');
  
  // Remove common punctuation but keep hyphens within words
  normalized = normalized.replace(/[,;:!?()]/g, ' ');
  
  // ===== STEP 4: Apply spelling normalization =====
  normalized = applySpellingNormalization(normalized);
  
  // ===== STEP 4.5: Protect compound terms where a descriptor changes product identity =====
  const IDENTITY_COMPOUNDS = [
    'minced garlic', 'minced ginger', 'roasted garlic',
    'cherry tomato', 'cherry tomatoes', 'grape tomato', 'grape tomatoes',
    'crushed tomatoes', 'crushed tomato', 'diced tomatoes', 'diced tomato',
    'creamed corn', 'smoked paprika', 'smoked salmon',
    'dried cranberries', 'dried apricots', 'shredded coconut', 'sliced almonds'
  ];
  
  let skipDescriptorStrip = false;
  for (const compound of IDENTITY_COMPOUNDS) {
    const re = new RegExp(`\\b${compound}\\b`, 'i');
    if (re.test(normalized)) {
      normalized = compound;
      skipDescriptorStrip = true;
      break;
    }
  }
  
  // ===== STEP 5: Strip ALL generic descriptors =====
  if (!skipDescriptorStrip) {
    normalized = stripGenericDescriptors(normalized);
  }
  
  // ===== STEP 6: Apply subtype family collapsing =====
  normalized = applySubtypeFamilyCollapsing(normalized);
  
  // ===== STEP 7: Remove trailing conjunctions and prepositions =====
  const trailingWords = ['and', 'with', 'or', 'for', 'in', 'of', 'to', 'the', 'a', 'an'];
  for (const word of trailingWords) {
    normalized = normalized.replace(new RegExp(`\\s+${word}\\s*$`, 'gi'), '');
    normalized = normalized.replace(new RegExp(`^\\s*${word}\\s+`, 'gi'), '');
  }
  
  // Clean up multiple spaces and trim
  normalized = normalized.replace(/\s+/g, ' ').trim();
  
  // ===== STEP 8: Additional cleanup patterns =====
  // Merge garlic clove variants → "garlic clove"
  normalized = normalized.replace(/\bgarlic\s+cloves?\b/gi, 'garlic clove');
  normalized = normalized.replace(/\bcloves?\s+of\s+garlic\b/gi, 'garlic clove');
  normalized = normalized.replace(/\bcloves?\s+garlic\b/gi, 'garlic clove');
  
  // ===== STEP 9: Plural/singular normalization for common plurals =====
  // Simple plural → singular for common produce
  const pluralToSingular = {
    'onions': 'onion', 'tomatoes': 'tomato', 'potatoes': 'potato',
    'carrots': 'carrot', 'mushrooms': 'mushroom', 'lemons': 'lemon',
    'limes': 'lime', 'avocados': 'avocado', 'bananas': 'banana',
    'apples': 'apple', 'oranges': 'orange', 'eggs': 'egg',
    'cucumbers': 'cucumber', 'peppers': 'pepper',
    'bay leaves': 'bay leaf'
  };
  
  for (const [plural, singular] of Object.entries(pluralToSingular)) {
    normalized = normalized.replace(new RegExp(`\\b${plural}\\b`, 'gi'), singular);
  }
  
  // ===== STEP 10: Protein cut normalization (singular → plural) =====
  const singularToPluralMap = {
    'fillet': 'fillets', 'breast': 'breasts', 'thigh': 'thighs',
    'drumstick': 'drumsticks', 'wing': 'wings', 'leg': 'legs',
    'chop': 'chops', 'steak': 'steaks', 'cutlet': 'cutlets',
    'tender': 'tenders', 'rib': 'ribs', 'loin': 'loins', 'shank': 'shanks'
  };
  
  const words = normalized.split(' ');
  const normalizedWords = words.map(word => singularToPluralMap[word] || word);
  normalized = normalizedWords.join(' ');
  
  // ===== STEP 11: Additional cleanup =====
  // Merge "thighs fillets" → "thighs" (fillets is redundant with cut type)
  normalized = normalized.replace(/\bthighs?\s+fillets?\b/gi, 'thighs');
  normalized = normalized.replace(/\bbreasts?\s+fillets?\b/gi, 'breasts');
  normalized = normalized.replace(/\bthigh\s+fillet\b/gi, 'thighs');
  normalized = normalized.replace(/\bbreast\s+fillet\b/gi, 'breasts');
  
  // Handle special cases
  normalized = normalized.replace(/\bbroccoli\s+florets?\b/gi, 'broccoli');
  normalized = normalized.replace(/\bbroccoli\s+heads?\b/gi, 'broccoli');
  normalized = normalized.replace(/\bmixed\s+leaf\s+salad\b/gi, 'salad greens');
  normalized = normalized.replace(/\bmixed\s+leaves?\s+salad\b/gi, 'salad greens');
  normalized = normalized.replace(/\bmixed\s+salad\s+leaves?\b/gi, 'salad greens');
  normalized = normalized.replace(/\bmixed\s+greens?\b/gi, 'salad greens');
  
  // Final cleanup
  normalized = normalized.replace(/\s+/g, ' ').trim();
  
  // Capitalize first letter of each word for groceryName
  const groceryName = normalized
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
  
  // Use derived quantity if available (from patterns like "juice of 3 lemons")
  const finalQuantity = derivedQuantity !== null ? derivedQuantity : extractedQuantity;
  
  return {
    displayName: displayName,
    groceryName: groceryName || displayName,
    extractedQuantity: finalQuantity,
    extractedUnit: extractedUnit,
    derivedQuantity: derivedQuantity,
    specialQuantityText: specialQuantityText
  };
}

// ===== PROCESS WATER DETECTION =====
// These are cooking process ingredients, not purchasable items
function isProcessWater(ingredientName) {
  if (!ingredientName || typeof ingredientName !== 'string') return false;
  const lower = ingredientName.toLowerCase().trim();
  
  // Plain "water" should always be excluded - it's never a grocery item
  if (lower === 'water') return true;
  
  // Patterns for process water that should be excluded from groceries
  const processWaterPatterns = [
    /\bpasta\s+water\b/,
    /\bcooking\s+water\b/,
    /\breserved\s+water\b/,
    /\bice\s+water\b/,
    /\biced\s+water\b/,
    /\bboiling\s+water\b/,
    /\bboiled\s+water\b/,
    /\bhot\s+water\b/,
    /\bcold\s+water\b/,
    /\bwarm\s+water\b/,
    /\blukewarm\s+water\b/,
    /\bstarchy\s+water\b/,
    /\bnoodle\s+water\b/,
    /\brice\s+water\b/,
    /\bpotato\s+water\b/
  ];
  
  return processWaterPatterns.some(pattern => pattern.test(lower));
}

// Lookup map for normalized grocery names -> actual stored names
let groceryNameMap = {}; // { normalizedLower: storedName }

function rebuildGroceryNameMap() {
  groceryNameMap = {};
  if (Array.isArray(groceryList)) {
    for (const item of groceryList) {
      if (item && item.name) {
        const { groceryName } = normalizeIngredientName(item.name);
        groceryNameMap[groceryName.toLowerCase()] = item.name;
      }
    }
  }
}

// ===== QUANTITY PARSING AND HANDLING =====
// Valid units that should be recognized (lowercase, will be normalized)
const VALID_UNITS = new Set([
  'g', 'gram', 'grams', 'kg', 'kilogram', 'kilograms',
  'ml', 'milliliter', 'milliliters', 'l', 'liter', 'liters', 'litre', 'litres',
  'oz', 'ounce', 'ounces', 'lb', 'lbs', 'pound', 'pounds',
  'cup', 'cups', 'tbsp', 'tablespoon', 'tablespoons', 'tsp', 'teaspoon', 'teaspoons',
  'piece', 'pieces', 'pcs', 'pc',
  'block', 'blocks', 'stick', 'sticks',
  'bunch', 'bunches', 'head', 'heads',
  'can', 'cans', 'bottle', 'bottles', 'box', 'boxes',
  'pack', 'packs', 'packet', 'packets', 'package', 'packages',
  'bag', 'bags', 'jar', 'jars',
  'slice', 'slices', 'clove', 'cloves',
  'stalk', 'stalks', 'sprig', 'sprigs',
  'fillet', 'fillets', 'breast', 'breasts', 'thigh', 'thighs'
]);

// Adjectives and descriptors that should NOT be treated as units
const INVALID_UNIT_TOKENS = new Set([
  'large', 'small', 'medium', 'big', 'tiny', 'extra',
  'fresh', 'frozen', 'dried', 'canned', 'raw', 'cooked',
  'diced', 'chopped', 'minced', 'sliced', 'grated', 'crushed',
  'organic', 'conventional', 'natural',
  'free', 'range', 'boneless', 'skinless',
  'whole', 'half', 'quartered',
  'ripe', 'unripe', 'green', 'red', 'yellow', 'white', 'brown', 'black',
  'hot', 'cold', 'warm', 'room',
  'lean', 'fatty', 'thick', 'thin',
  'egg', 'eggs'
]);

// Check if a token is a valid unit
function isValidUnit(token) {
  if (!token) return false;
  const lower = token.toLowerCase().trim();
  if (INVALID_UNIT_TOKENS.has(lower)) return false;
  return VALID_UNITS.has(lower);
}

// ===== CENTRALIZED PANTRY "NO PIECE" LOGIC =====
// Items that shouldn't get "1 piece" auto-assigned when no quantity is specified
// These are typically bulk/volume items, not countable items
// Note: Uses canonical names after normalization (e.g., "soy sauce" not "dark soy sauce")
const PANTRY_STAPLE_EXACT = new Set([
  'salt', 'sea salt', 'kosher salt',
  'black pepper', 'white pepper', 'pepper',
  'paprika', 'smoked paprika',
  'chilli powder', 'chili powder',
  'cayenne pepper', 'cayenne',
  'red pepper flakes', 'chili flakes', 'chilli flakes',
  'garlic powder', 'onion powder',
  'ground cumin', 'cumin',
  'ground coriander', 'coriander',
  'turmeric', 'cinnamon', 'nutmeg', 'allspice',
  'curry powder', 'garam masala',
  'five spice', 'chinese five spice',
  'taco seasoning', 'italian seasoning',
  'mixed herbs', 'steak seasoning',
  'dried oregano', 'dried basil', 'dried thyme', 'dried rosemary',
  'dried parsley', 'dried dill', 'dried sage', 'dried tarragon',
  'dried marjoram', 'dried chives', 'bay leaves', 'bay leaf',
  'olive oil', 'vegetable oil', 'sesame oil', 'coconut oil', 'canola oil', 'sunflower oil',
  'soy sauce', 'fish sauce', 'oyster sauce', 'worcestershire sauce',
  'vinegar', 'balsamic vinegar', 'rice vinegar', 'white wine vinegar', 'red wine vinegar',
  'honey', 'sugar', 'brown sugar', 'maple syrup',
  'flour', 'all-purpose flour', 'cornstarch',
  'baking soda', 'baking powder'
]);

const PANTRY_STAPLE_PATTERNS = [
  /\bsalt\b/i,
  /\bblack\s*pepper\b/i,
  /\bwhite\s*pepper\b/i,
  /\bpaprika\b/i,
  /\bsmoked\s*paprika\b/i,
  /\bchil[li]+\s*powder\b/i,
  /\bcayenne\b/i,
  /\bred\s*pepper\s*flakes?\b/i,
  /\bgarlic\s*powder\b/i,
  /\bonion\s*powder\b/i,
  /\bcumin\b/i,
  /\bground\s*coriander\b/i,
  /\bturmeric\b/i,
  /\bcinnamon\b/i,
  /\bnutmeg\b/i,
  /\ballspice\b/i,
  /\bcurry\s*powder\b/i,
  /\bgaram\s*masala\b/i,
  /\bfive\s*spice\b/i,
  /\btaco\s*seasoning\b/i,
  /\bitalian\s*seasoning\b/i,
  /\bmixed\s*herbs?\b/i,
  /\bsteak\s*seasoning\b/i,
  /\bbay\s*leaves?\b/i,
  /\bdried\s+(oregano|basil|thyme|rosemary|parsley|dill|sage|tarragon|marjoram|chives)\b/i,
  /\boil\b/i,
  /\bsoy\s*sauce\b/i,
  /\bfish\s*sauce\b/i,
  /\boyster\s*sauce\b/i,
  /\bworcestershire\b/i,
  /\bvinegar\b/i,
  /\bhoney\b/i,
  /\bsugar\b/i,
  /\bmaple\s*syrup\b/i,
  /\bflour\b/i,
  /\bcornstarch\b/i,
  /\bbaking\s*(soda|powder)\b/i
];

function isPantryStaple(ingredientName) {
  if (!ingredientName) return false;
  const lowerName = ingredientName.toLowerCase().trim();
  if (PANTRY_STAPLE_EXACT.has(lowerName)) return true;
  return PANTRY_STAPLE_PATTERNS.some(pattern => pattern.test(lowerName));
}

function isPantryStapleLargeQuantity(qty, unit) {
  if (!qty || qty <= 0) return false;
  const u = (unit || '').toLowerCase();
  const grams = convertQtyToGrams(qty, u);
  if (grams !== null && grams >= 15) return true;
  const tbsp = convertQtyToTbsp(qty, u);
  if (tbsp !== null && tbsp >= 2) return true;
  return false;
}

function convertQtyToGrams(qty, unit) {
  const map = { 'g': 1, 'kg': 1000, 'oz': 28.35, 'lb': 453.6 };
  if (map[unit] !== undefined) return qty * map[unit];
  return null;
}

function convertQtyToTbsp(qty, unit) {
  const map = {
    'tbsp': 1, 'tablespoon': 1, 'tablespoons': 1,
    'tsp': 1/3, 'teaspoon': 1/3, 'teaspoons': 1/3,
    'cup': 16, 'cups': 16,
    'ml': 1/15, 'l': 1000/15
  };
  if (map[unit] !== undefined) return qty * map[unit];
  return null;
}

const PANTRY_NO_PIECE_EXACT = new Set([
  // Seasonings - salt & pepper variants
  'salt', 'pepper', 'black pepper', 'white pepper', 'sea salt', 'kosher salt',
  // Oils
  'olive oil', 'vegetable oil', 'sesame oil', 'coconut oil', 'canola oil', 'sunflower oil',
  // Sauces
  'soy sauce', 'fish sauce', 'oyster sauce', 'worcestershire sauce',
  // Vinegars
  'vinegar', 'balsamic vinegar', 'rice vinegar', 'white wine vinegar', 'red wine vinegar',
  // Sweeteners
  'honey', 'sugar', 'superfine sugar', 'powdered sugar', 'brown sugar', 'maple syrup',
  // Flours & starches
  'flour', 'all-purpose flour', 'self-rising flour', 'bread flour', 'cornstarch',
  // Grains & pasta
  'rice', 'pasta', 'spaghetti', 'penne', 'fettuccine', 'macaroni', 'noodles',
  // Spices - ground & whole
  'cumin', 'turmeric', 'paprika', 'smoked paprika', 'curry powder', 'garam masala',
  'chili powder', 'cayenne', 'cayenne pepper', 'chili flakes', 'red pepper flakes',
  'coriander', 'cardamom', 'fennel seeds', 'mustard seeds', 'caraway seeds',
  'cinnamon', 'nutmeg', 'allspice', 'cloves', 'star anise',
  'garlic powder', 'onion powder', 'ginger powder', 'ground ginger',
  'italian seasoning', 'herbs de provence', 'chinese five spice', 'za\'atar',
  // Fresh & dried herbs
  'cilantro', 'oregano', 'thyme', 'rosemary', 'basil', 'parsley', 'dill', 'mint',
  'sage', 'tarragon', 'chives', 'marjoram',
  // Liquids & dairy
  'stock', 'broth', 'chicken stock', 'beef stock', 'vegetable stock',
  'water', 'milk', 'cream', 'yogurt', 'butter',
  // Zest
  'lemon zest', 'lime zest', 'orange zest',
  // Leavening
  'baking soda', 'baking powder', 'yeast'
]);

// Word-boundary patterns for common pantry terms (avoid substring false positives)
const PANTRY_WORD_PATTERNS = [
  /\boil\b/i,           // Matches "oil" but not "boiled" or "foil"
  /\bsalt\b/i,          // Matches "salt" but not "salted" (butter) - we want separate salt
  /\bpepper\b/i,        // Matches "pepper" but not "pepperoni"
  /\bflour\b/i,         // Matches "flour" but not "cauliflower"
  /\brice\b/i,          // Matches "rice" but not "price"
  /\bstock\b/i,         // Matches "stock" but not "livestock"
  /\bbroth\b/i,
  /\bsugar\b/i,
  /\bvinegar\b/i,
  /\bhoney\b/i,
  /\bmilk\b/i,
  /\bcream\b/i,
  /\bbutter\b/i,
  /\bwater\b/i,
  // Spices and seasonings
  /\bpaprika\b/i,
  /\bcumin\b/i,
  /\bturmeric\b/i,
  /\bcayenne\b/i,
  /\bcinnamon\b/i,
  /\bnutmeg\b/i,
  /\bpowder\b/i,        // Matches "garlic powder", "onion powder", etc.
  /\bseeds?\b/i,        // Matches "fennel seeds", "mustard seed", etc.
  /\bflakes?\b/i,       // Matches "chili flakes", "red pepper flakes"
  /\bseasoning\b/i,     // Matches "italian seasoning", etc.
  /\bspice\b/i,         // Matches "chinese five spice", etc.
  // Herbs
  /\boregano\b/i,
  /\bthyme\b/i,
  /\brosemary\b/i,
  /\bbasil\b/i,
  /\bparsley\b/i,
  /\bdill\b/i,
  /\bmint\b/i,
  /\bcilantro\b/i,
  /\bsage\b/i,
  /\btarragon\b/i,
  /\bzest\b/i
];

// Check if an ingredient is a pantry item that shouldn't get "1 piece" default
function isPantryNoPieceItem(ingredientName) {
  if (!ingredientName) return false;
  const lowerName = ingredientName.toLowerCase().trim();
  
  // First check exact matches (most reliable)
  if (PANTRY_NO_PIECE_EXACT.has(lowerName)) return true;
  
  // Then check word-boundary patterns (avoid substring false positives)
  return PANTRY_WORD_PATTERNS.some(pattern => pattern.test(lowerName));
}

// Parse quantity and unit from ingredient strings like "50g butter", "butter 50g", "2 cups milk"
// Returns { value, unit, isFallback } - isFallback is true when no quantity was found and default was used
function parseQuantityFromString(ingredientString) {
  if (!ingredientString || typeof ingredientString !== 'string') {
    return { value: 1, unit: '', isFallback: true };
  }
  
  const str = ingredientString.trim();
  if (!str) return { value: 1, unit: '', isFallback: true };
  
  // Try to match fraction first (1/2, 1 1/2, etc.)
  const fractionMatch = str.match(/^(\d+\s+)?(\d+\/\d+)\s*([a-zA-Z]+)?/);
  if (fractionMatch) {
    const whole = fractionMatch[1] ? parseInt(fractionMatch[1].trim(), 10) : 0;
    const [num, denom] = fractionMatch[2].split('/').map(n => parseInt(n, 10));
    const fractionValue = denom ? whole + (num / denom) : whole;
    const rawUnit = fractionMatch[3] ? fractionMatch[3].toLowerCase() : null;
    const unit = (rawUnit && isValidUnit(rawUnit)) ? normalizeUnitName(rawUnit) : '';
    if (fractionValue > 0) {
      return { value: fractionValue, unit, isFallback: false };
    }
  }
  
  // Try to match Unicode fractions (½, ¼, etc.)
  const unicodeFractions = {
    '½': 0.5, '⅓': 0.333, '⅔': 0.667, '¼': 0.25, '¾': 0.75,
    '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8,
    '⅙': 0.167, '⅚': 0.833, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875
  };
  
  for (const [char, val] of Object.entries(unicodeFractions)) {
    if (str.includes(char)) {
      const unicodeMatch = str.match(new RegExp(`(\\d+)?\\s*${char}\\s*([a-zA-Z]+)?`));
      if (unicodeMatch) {
        const whole = unicodeMatch[1] ? parseInt(unicodeMatch[1], 10) : 0;
        const rawUnit = unicodeMatch[2] ? unicodeMatch[2].toLowerCase() : null;
        const unit = (rawUnit && isValidUnit(rawUnit)) ? normalizeUnitName(rawUnit) : '';
        return { value: whole + val, unit, isFallback: false };
      }
    }
  }
  
  // Pattern: Number at start with unit (e.g., "50g butter", "2 cups milk")
  const startPattern = str.match(/^([\d.]+)\s*([a-zA-Z]+)?\s/);
  if (startPattern) {
    const value = parseFloat(startPattern[1]);
    const rawUnit = startPattern[2] ? startPattern[2].toLowerCase() : null;
    const unit = (rawUnit && isValidUnit(rawUnit)) ? normalizeUnitName(rawUnit) : '';
    if (value > 0) {
      return { value, unit, isFallback: false };
    }
  }
  
  // Pattern: Number and unit attached at end (e.g., "butter 50g")
  const endPattern = str.match(/\s([\d.]+)\s*([a-zA-Z]+)$/);
  if (endPattern) {
    const value = parseFloat(endPattern[1]);
    const rawUnit = endPattern[2] ? endPattern[2].toLowerCase() : null;
    const unit = (rawUnit && isValidUnit(rawUnit)) ? normalizeUnitName(rawUnit) : '';
    if (value > 0) {
      return { value, unit, isFallback: false };
    }
  }
  
  // Pattern: Number and unit at the very end with no space (e.g., "butter50g")
  const attachedEndPattern = str.match(/([\d.]+)([a-zA-Z]+)$/);
  if (attachedEndPattern) {
    const value = parseFloat(attachedEndPattern[1]);
    const rawUnit = attachedEndPattern[2].toLowerCase();
    if (isValidUnit(rawUnit)) {
      const unit = normalizeUnitName(rawUnit);
      if (value > 0) {
        return { value, unit, isFallback: false };
      }
    }
  }
  
  // Pattern: Just a number at start or end (no unit)
  const justNumberStart = str.match(/^([\d.]+)\s+/);
  if (justNumberStart) {
    const value = parseFloat(justNumberStart[1]);
    if (value > 0) {
      return { value, unit: '', isFallback: false };
    }
  }
  
  const justNumberEnd = str.match(/\s+([\d.]+)$/);
  if (justNumberEnd) {
    const value = parseFloat(justNumberEnd[1]);
    if (value > 0) {
      return { value, unit: '', isFallback: false };
    }
  }
  
  // Default: no quantity, no unit
  return { value: 1, unit: '', isFallback: true };
}

// Normalize unit names to a canonical form
function normalizeUnitName(unit) {
  if (!unit) return '';
  const u = unit.toLowerCase().trim();
  
  const unitMap = {
    'grams': 'g', 'gram': 'g',
    'kilograms': 'kg', 'kilogram': 'kg',
    'milliliters': 'ml', 'milliliter': 'ml',
    'liters': 'L', 'liter': 'L', 'litres': 'L', 'litre': 'L', 'l': 'L',
    'ounces': 'oz', 'ounce': 'oz',
    'pounds': 'lb', 'pound': 'lb', 'lbs': 'lb',
    'cups': 'cup',
    'tablespoons': 'tbsp', 'tablespoon': 'tbsp',
    'teaspoons': 'tsp', 'teaspoon': 'tsp',
    'pieces': 'piece', 'pcs': 'piece', 'pc': 'piece',
    'blocks': 'block', 'sticks': 'stick',
    'bunches': 'bunch', 'heads': 'head',
    'cans': 'can', 'packs': 'pack', 'packets': 'pack', 'packet': 'pack', 'packages': 'pack', 'package': 'pack',
    'slices': 'slice', 'cloves': 'clove',
    'fillets': 'fillet', 'breasts': 'breast', 'thighs': 'thigh'
  };
  
  return unitMap[u] || u;
}

// Format a single quantity entry for display
function formatQuantityEntry(entry) {
  if (!entry) return '';
  
  const unit = entry.unit || '';
  
  // Special quantity text (as needed, etc.) - show just the text, "to taste" shows blank
  const specialTexts = ['as needed', 'optional', 'for garnish'];
  if (unit.toLowerCase() === 'to taste') return '';
  if (specialTexts.includes(unit.toLowerCase())) {
    return unit;
  }
  
  if (typeof entry.value !== 'number') return '';
  
  const formattedValue = formatQuantityAsFraction(entry.value);
  
  // No unit - just show value or skip if value is 0/1 with no unit (pantry items)
  if (!unit) {
    return entry.value > 0 ? formattedValue : '';
  }
  
  // For small weight/volume units, attach directly (e.g., "50g")
  if (['g', 'kg', 'ml', 'L', 'oz', 'lb'].includes(unit)) {
    return `${formattedValue}${unit}`;
  }
  
  // For count units, add space (e.g., "2 cups", "1 piece")
  return `${formattedValue} ${unit}`;
}

// Format quantity array for display (handles multiple units)
function formatQuantityDisplay(quantities) {
  if (!quantities || !Array.isArray(quantities) || quantities.length === 0) {
    return '';  // Return empty instead of '1 piece' for items with no quantity
  }
  
  // Special quantity texts that should be shown even with value 0
  const specialTexts = ['as needed', 'optional', 'for garnish'];
  
  // Filter out any invalid entries and entries with empty units that have no meaningful quantity
  const validEntries = quantities.filter(q => {
    if (!q) return false;
    // "to taste" should show blank - filter it out
    if (q.unit && q.unit.toLowerCase() === 'to taste') return false;
    // Allow special quantity texts even with value 0
    if (q.unit && specialTexts.includes(q.unit.toLowerCase())) return true;
    if (typeof q.value !== 'number' || q.value <= 0) return false;
    // Skip empty-unit entries with value 0 (pantry items)
    if (!q.unit && q.value === 0) return false;
    return true;
  });
  
  if (validEntries.length === 0) {
    return '';  // Return empty instead of '1 piece'
  }
  
  let entriesToShow = validEntries;
  
  // Format each entry and join with middle dot separator for better scanability
  const formatted = entriesToShow.map(formatQuantityEntry).filter(s => s).join(' · ');
  return formatted || '';
}

// Migrate old itemQuantities format (number) to new format (array of {value, unit})
function migrateItemQuantities() {
  if (!itemQuantities || typeof itemQuantities !== 'object') {
    itemQuantities = {};
    return;
  }
  
  for (const itemName of Object.keys(itemQuantities)) {
    const value = itemQuantities[itemName];
    
    // Already in new format
    if (Array.isArray(value)) continue;
    
    // Old format: number -> convert to array
    if (typeof value === 'number') {
      // Preserve existing numeric value; for pantry items, use empty unit instead of 'piece'
      const unit = '';
      itemQuantities[itemName] = [{ value: value, unit: unit }];
    } else {
      itemQuantities[itemName] = [];
    }
  }
}

function migratePantryNoPieceItems() {
  if (!itemQuantities || typeof itemQuantities !== 'object') return;
  for (const itemName of Object.keys(itemQuantities)) {
    const quantities = itemQuantities[itemName];
    if (!Array.isArray(quantities)) continue;
    
    if (isPantryNoPieceItem(itemName)) {
      const filtered = quantities.filter(q => {
        if (q.unit === 'piece' || q.unit === 'pieces') return false;
        if (!q.unit && q.value > 0 && q.value <= 2) return false;
        return true;
      });
      if (filtered.length !== quantities.length) {
        itemQuantities[itemName] = filtered;
      }
    } else {
      let changed = false;
      for (const q of quantities) {
        if (q.unit === 'piece' || q.unit === 'pieces') {
          q.unit = '';
          changed = true;
        }
      }
    }
  }
}

// Migrate grocery items with embedded quantities in their names
// e.g., "1 cup coconut milk" → "Coconut Milk" with quantity [{ value: 1, unit: 'cup' }]
function migrateEmbeddedQuantitiesInNames() {
  if (!Array.isArray(groceryList) || groceryList.length === 0) {
    return;
  }
  
  let migratedCount = 0;
  const newGroceryList = [];
  const nameMergeMap = {}; // Track items to merge: { normalizedKey: { name, quantities, prices, aisles, sources } }
  
  for (const item of groceryList) {
    if (!item || !item.name) continue;
    
    const originalName = item.name;
    const { groceryName, extractedQuantity, extractedUnit } = normalizeIngredientName(originalName);
    const normalizedKey = groceryName.toLowerCase();
    
    // Check if the name changed (had embedded quantity or needed normalization)
    const nameChanged = groceryName !== originalName;
    
    if (!nameMergeMap[normalizedKey]) {
      nameMergeMap[normalizedKey] = {
        name: groceryName,
        originalNames: [originalName],
        quantities: [],
        price: null,
        aisle: null,
        sources: []
      };
    } else {
      nameMergeMap[normalizedKey].originalNames.push(originalName);
    }
    
    const entry = nameMergeMap[normalizedKey];
    
    // Collect quantities from itemQuantities for the original name
    if (itemQuantities && itemQuantities[originalName]) {
      const existingQty = itemQuantities[originalName];
      if (Array.isArray(existingQty)) {
        entry.quantities.push(...existingQty);
      }
    }
    
    // Add extracted quantity from name if not already in quantities
    if (extractedQuantity !== null) {
      const unit = extractedUnit || '';
      const alreadyHasThisQty = entry.quantities.some(q => 
        Math.abs(q.value - extractedQuantity) < 0.01 && normalizeUnitName(q.unit) === normalizeUnitName(unit)
      );
      if (!alreadyHasThisQty) {
        entry.quantities.push({ value: extractedQuantity, unit: unit });
      }
    }
    
    // Collect price from original name
    if (itemPrices && itemPrices[originalName] && !entry.price) {
      entry.price = itemPrices[originalName];
    }
    
    // Collect aisle from original name
    if (itemAisles && itemAisles[originalName] && !entry.aisle) {
      entry.aisle = itemAisles[originalName];
    }
    
    // Collect sources from original name
    if (itemSources && itemSources[originalName]) {
      const existingSources = itemSources[originalName];
      if (Array.isArray(existingSources)) {
        entry.sources.push(...existingSources);
      }
    }
    
    if (nameChanged) {
      migratedCount++;
    }
  }
  
  // Rebuild groceryList and related objects from merge map
  const newItemQuantities = {};
  const newItemPrices = {};
  const newItemAisles = {};
  const newItemSources = {};
  
  for (const normalizedKey of Object.keys(nameMergeMap)) {
    const entry = nameMergeMap[normalizedKey];
    const name = entry.name;
    
    newGroceryList.push({ name: name, measurement: '' });
    
    const mergedQuantities = mergeQuantityArrays(entry.quantities);
    if (mergedQuantities.length > 0) {
      newItemQuantities[name] = mergedQuantities;
    } else {
      newItemQuantities[name] = entry.quantities.length > 0 ? entry.quantities : [];
    }
    
    if (entry.price) {
      newItemPrices[name] = entry.price;
    }
    
    if (entry.aisle) {
      newItemAisles[name] = entry.aisle;
    }
    
    // Dedupe sources
    if (entry.sources.length > 0) {
      const uniqueSources = [];
      const seenSources = new Set();
      for (const src of entry.sources) {
        const key = `${src.name}-${src.isCustom}`;
        if (!seenSources.has(key)) {
          seenSources.add(key);
          uniqueSources.push(src);
        }
      }
      newItemSources[name] = uniqueSources;
    }
  }
  
  // Replace global objects
  groceryList = newGroceryList;
  itemQuantities = newItemQuantities;
  
  // Only update prices/aisles/sources if we have entries
  if (Object.keys(newItemPrices).length > 0) {
    itemPrices = newItemPrices;
  }
  if (Object.keys(newItemAisles).length > 0) {
    itemAisles = newItemAisles;
  }
  if (Object.keys(newItemSources).length > 0) {
    itemSources = newItemSources;
  }
  
  if (migratedCount > 0) {
    console.log(`🔄 Migrated ${migratedCount} grocery items with embedded quantities or descriptors`);
  }
}

// Helper: Merge quantity arrays, summing same units
function mergeQuantityArrays(quantities) {
  if (!quantities || quantities.length === 0) return [];
  
  const byUnit = {};
  for (const q of quantities) {
    if (!q || typeof q.value !== 'number') continue;
    const unit = normalizeUnitName(q.unit || '');
    if (!byUnit[unit]) {
      byUnit[unit] = 0;
    }
    byUnit[unit] += q.value;
  }
  
  return Object.entries(byUnit)
    .filter(([unit, value]) => value > 0)
    .map(([unit, value]) => ({ value, unit }));
}

// Unit conversion to base units
function convertToBaseUnit(value, unit) {
  const conversions = {
    'kg': { base: 'g', factor: 1000 },
    'g': { base: 'g', factor: 1 },
    'oz': { base: 'g', factor: 28.35 },
    'lb': { base: 'g', factor: 453.6 },
    'L': { base: 'ml', factor: 1000 },
    'l': { base: 'ml', factor: 1000 },
    'ml': { base: 'ml', factor: 1 }
  };
  
  const normUnit = normalizeUnitName(unit);
  if (conversions[normUnit]) {
    return {
      value: value * conversions[normUnit].factor,
      baseUnit: conversions[normUnit].base,
      wasConverted: true
    };
  }
  return { value, baseUnit: normUnit, wasConverted: false };
}

// Format converted quantities back to readable form
function formatFromBaseUnit(value, baseUnit) {
  if (baseUnit === 'g' && value >= 1000) {
    return { value: value / 1000, unit: 'kg' };
  }
  if (baseUnit === 'ml' && value >= 1000) {
    return { value: value / 1000, unit: 'L' };
  }
  return { value, unit: baseUnit };
}

// Add or merge a quantity to an item's quantity array
function addQuantityToItem(itemName, newQuantity) {
  if (!itemQuantities || typeof itemQuantities !== 'object') {
    itemQuantities = {};
  }
  
  // Ensure the item has a valid quantity array
  if (!itemQuantities[itemName] || !Array.isArray(itemQuantities[itemName])) {
    itemQuantities[itemName] = [];
  }
  
  const quantities = itemQuantities[itemName];
  const normalizedUnit = normalizeUnitName(newQuantity.unit);
  
  // Try to convert the new quantity to a base unit
  const newConverted = convertToBaseUnit(newQuantity.value, normalizedUnit);
  
  // Check if we already have this exact unit
  const exactMatchIndex = quantities.findIndex(q => normalizeUnitName(q.unit) === normalizedUnit);
  
  if (exactMatchIndex >= 0) {
    // Same exact unit exists - sum the values
    quantities[exactMatchIndex].value += newQuantity.value;
    return;
  }
  
  // If new quantity was converted, check if we have a compatible unit to merge with
  if (newConverted.wasConverted) {
    for (let i = 0; i < quantities.length; i++) {
      const existing = quantities[i];
      const existingConverted = convertToBaseUnit(existing.value, existing.unit);
      
      if (existingConverted.wasConverted && existingConverted.baseUnit === newConverted.baseUnit) {
        // Compatible units - sum in base units and format back
        const totalBaseValue = existingConverted.value + newConverted.value;
        const formatted = formatFromBaseUnit(totalBaseValue, newConverted.baseUnit);
        quantities[i] = { value: formatted.value, unit: formatted.unit };
        return;
      }
    }
  }
  
  // No compatible unit found - append as new entry
  quantities.push({ value: newQuantity.value, unit: normalizedUnit });
}

// ===== FRACTION FORMATTING =====
function formatQuantityAsFraction(num) {
  if (num === null || num === undefined || isNaN(num)) return '';
  
  const n = parseFloat(num);
  if (n === 0) return '0';
  
  const wholeNumber = Math.floor(n);
  const decimal = n - wholeNumber;
  
  // Common fraction mappings using Unicode fraction characters
  const fractions = [
    { decimal: 0.125, display: '⅛' },
    { decimal: 0.25, display: '¼' },
    { decimal: 0.33, display: '⅓' },
    { decimal: 0.333, display: '⅓' },
    { decimal: 0.375, display: '⅜' },
    { decimal: 0.5, display: '½' },
    { decimal: 0.625, display: '⅝' },
    { decimal: 0.67, display: '⅔' },
    { decimal: 0.666, display: '⅔' },
    { decimal: 0.75, display: '¾' },
    { decimal: 0.875, display: '⅞' }
  ];
  
  // Check if decimal matches a known fraction (within tolerance)
  let fractionPart = '';
  for (const f of fractions) {
    if (Math.abs(decimal - f.decimal) < 0.02) {
      fractionPart = f.display;
      break;
    }
  }
  
  if (fractionPart) {
    if (wholeNumber === 0) {
      return fractionPart;
    } else {
      return `${wholeNumber}${fractionPart}`;
    }
  }
  
  // No fraction match - return as decimal, cleaned up
  if (Number.isInteger(n)) {
    return n.toString();
  }
  return n.toFixed(2).replace(/\.?0+$/, '');
}

function formatMeasurementFractions(measurement) {
  if (!measurement) return '';
  
  // Match leading number (decimal or not) followed by optional space and unit
  const match = String(measurement).match(/^([\d.]+)\s*(.*)$/);
  if (match) {
    const num = parseFloat(match[1]);
    const unit = match[2] || '';
    const formattedNum = formatQuantityAsFraction(num);
    return unit ? `${formattedNum} ${unit}`.trim() : formattedNum;
  }
  return measurement;
}

// Parse user input that may contain fractions (1/2, ½, 1 1/2, etc.) into a number
function parseFractionInput(input) {
  if (!input || typeof input !== 'string') return null;
  
  const str = input.trim();
  if (!str) return null;
  
  // Unicode fraction character mappings
  const unicodeFractions = {
    '½': 0.5, '⅓': 0.333, '⅔': 0.667, '¼': 0.25, '¾': 0.75,
    '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8,
    '⅙': 0.167, '⅚': 0.833, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875
  };
  
  // Check for unicode fractions (e.g., "1½" or just "½")
  for (const [char, val] of Object.entries(unicodeFractions)) {
    if (str.includes(char)) {
      const parts = str.split(char);
      const whole = parseFloat(parts[0]) || 0;
      return whole + val;
    }
  }
  
  // Check for text fractions like "1/2" or "1 1/2"
  const mixedMatch = str.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixedMatch) {
    const whole = parseInt(mixedMatch[1], 10);
    const num = parseInt(mixedMatch[2], 10);
    const denom = parseInt(mixedMatch[3], 10);
    return denom ? whole + num / denom : whole;
  }
  
  const fractionMatch = str.match(/^(\d+)\/(\d+)$/);
  if (fractionMatch) {
    const num = parseInt(fractionMatch[1], 10);
    const denom = parseInt(fractionMatch[2], 10);
    return denom ? num / denom : null;
  }
  
  // Try parsing as a regular number
  const num = parseFloat(str);
  return isNaN(num) ? null : num;
}

// ===== NUTRITION CALORIE DATABASE =====
// Values are kcal per gram (RAW unless noted)
const CALORIE_DATABASE = {
  // Proteins (calories per gram - RAW values)
  'chicken': 1.65, 'chicken breast': 1.65, 'chicken thigh': 1.77, 'chicken wing': 2.03,
  'beef': 2.50, 'ground beef': 2.50, 'steak': 2.71, 'sirloin': 2.08, 'ribeye': 2.91,
  'lean beef': 1.37, 'lean ground beef': 1.37,
  'beef patty': 2.10, 'patty': 2.10, 'lean beef patty': 1.70, 'lean patty': 1.70,
  'lean turkey': 1.04, 'lean pork': 1.43, 'lean chicken': 1.10,
  'pork': 2.42, 'pork chop': 2.31, 'pork loin': 1.43, 'bacon': 5.41, 'ham': 1.45,
  'lamb': 2.94, 'lamb chop': 2.94, 'veal': 1.72,
  'turkey': 1.19, 'turkey breast': 1.04, 'duck': 3.37,
  'fish': 2.06, 'salmon': 2.08, 'tuna': 1.32, 'cod': 0.82, 'tilapia': 0.96,
  'shrimp': 0.99, 'prawn': 0.99, 'lobster': 0.89, 'crab': 0.97, 'scallop': 1.11,
  'egg': 1.55, 'eggs': 1.55, 'egg white': 0.52, 'egg yolk': 3.22,
  'tofu': 0.76, 'tempeh': 1.93, 'seitan': 1.25,
  'sausage': 3.01, 'hot dog': 2.90, 'pepperoni': 4.94, 'salami': 3.36,
  
  // Deli & Prepared Meats (calories per gram - cooked/prepared)
  'deli turkey': 1.04, 'turkey slices': 1.04, 'deli ham': 1.45, 'ham slices': 1.45,
  'deli chicken': 1.65, 'chicken slices': 1.65, 'roast beef slices': 1.43,
  'rotisserie chicken': 1.90, 'prosciutto': 2.50, 'pancetta': 4.58,
  'chorizo': 4.55, 'mortadella': 3.11, 'pastrami': 1.33, 'corned beef': 2.51,
  'beef jerky': 4.10, 'turkey jerky': 1.16,
  
  // Canned Proteins
  'canned tuna': 0.86, 'tuna in water': 0.86, 'tuna in oil': 1.98,
  'canned salmon': 1.67, 'canned chicken': 1.50, 'canned sardines': 2.08,
  'anchovies': 2.10, 'anchovy': 2.10,

  // Dairy (calories per gram)
  'milk': 0.42, 'whole milk': 0.61, 'skim milk': 0.34, '2% milk': 0.50,
  'cream': 3.40, 'heavy cream': 3.40, 'whipping cream': 3.40, 'sour cream': 1.98,
  'half and half': 1.31,
  'butter': 7.17, 'margarine': 7.19, 'ghee': 9.00,
  'cheese': 4.02, 'cheddar': 4.02, 'mozzarella': 2.80, 'parmesan': 4.31,
  'feta': 2.64, 'cream cheese': 3.42, 'ricotta': 1.74, 'cottage cheese': 0.98,
  'goat cheese': 3.64, 'goats cheese': 3.64, 'chevre': 3.64, // Full-fat goat cheese
  'brie': 3.34, 'gouda': 3.56, 'swiss': 3.80, 'provolone': 3.51,
  'yogurt': 0.59, 'greek yogurt': 0.97, 'plain yogurt': 0.61,
  'kefir': 0.41, 'skyr': 0.63,
  
  // Dairy Alternatives (calories per gram/ml)
  'oat milk': 0.43, 'almond milk': 0.15, 'soy milk': 0.33, 'coconut milk beverage': 0.19,
  'rice milk': 0.47, 'cashew milk': 0.25, 'hemp milk': 0.46, 'flax milk': 0.25,
  'oat cream': 1.00, 'coconut cream': 1.95, 'plant creamer': 1.00, 'coffee creamer': 1.20,
  'coconut yogurt': 1.10, 'almond yogurt': 0.70, 'soy yogurt': 0.54, 'oat yogurt': 0.79,
  'vegan cheese': 2.50, 'vegan butter': 6.30, 'plant butter': 6.30,

  // Grains (calories per gram - dry/raw unless noted)
  'rice': 1.30, 'white rice': 1.30, 'brown rice': 1.11, 'basmati': 1.21,
  'pasta': 1.31, 'spaghetti': 1.31, 'penne': 1.31, 'macaroni': 1.31, 'noodles': 1.38,
  'bread': 2.65, 'white bread': 2.67, 'whole wheat bread': 2.47, 'sourdough': 2.74,
  'flour': 3.64, 'all purpose flour': 3.64, 'whole wheat flour': 3.40, 'bread flour': 3.61,
  'oats': 3.89, 'oatmeal': 0.68, 'rolled oats': 3.79,
  'quinoa': 3.68, 'quinoa cooked': 1.20, 'couscous': 1.12, 'bulgur': 0.83, 'barley': 3.54,
  'cornmeal': 3.62, 'polenta': 0.70, 'grits': 0.65,
  'tortilla': 3.06, 'pita': 2.75, 'naan': 2.90, 'bagel': 2.75,
  'wrap': 2.91, 'wraps': 2.91, 'wholemeal wrap': 2.65, 'wholemeal wraps': 2.65,
  'taco shell': 4.90, 'taco shells': 4.90, 'corn chips': 5.00, 'tortilla chips': 4.89,
  'cracker': 4.84, 'breadcrumbs': 3.95, 'panko': 3.95,
  'cereal': 3.79, 'granola': 4.89, 'muesli': 3.40,
  
  // International Noodles & Grains
  'rice noodles': 3.60, 'vermicelli': 3.60, 'glass noodles': 3.34, 'cellophane noodles': 3.34,
  'udon': 1.05, 'udon noodles': 1.05, 'soba': 0.99, 'soba noodles': 0.99,
  'ramen noodles': 4.36, 'instant noodles': 4.36, 'egg noodles': 1.38,
  'rice paper': 3.33, 'wonton wrappers': 2.91, 'spring roll wrappers': 3.00,
  'phyllo': 3.00, 'filo': 3.00, 'puff pastry': 4.00,

  // Vegetables (calories per gram - raw)
  'onion': 0.40, 'garlic': 1.49, 'shallot': 0.72, 'leek': 0.61,
  'tomato': 0.18, 'cherry tomato': 0.18, 'sun dried tomato': 2.58,
  'potato': 0.77, 'sweet potato': 0.86, 'yam': 1.18,
  'carrot': 0.41, 'celery': 0.14, 'cucumber': 0.15,
  'broccoli': 0.34, 'cauliflower': 0.25, 'cabbage': 0.25, 'brussels sprouts': 0.43,
  'spinach': 0.23, 'kale': 0.49, 'lettuce': 0.15, 'arugula': 0.25, 'rocket': 0.25,
  'mixed vegetables': 0.35, 'frozen vegetables': 0.35, 'mixed frozen vegetables': 0.35,
  'pepper': 0.31, 'bell pepper': 0.31, 'capsicum': 0.31, 'jalapeno': 0.29,
  'zucchini': 0.17, 'squash': 0.16, 'eggplant': 0.25, 'pumpkin': 0.26,
  'mushroom': 0.22, 'mushrooms': 0.22, 'portobello': 0.22, 'shiitake': 0.34,
  'corn': 0.86, 'peas': 0.81, 'green beans': 0.31, 'snap peas': 0.42,
  'asparagus': 0.20, 'artichoke': 0.47, 'beet': 0.43, 'beetroot': 0.43,
  'radish': 0.16, 'turnip': 0.28, 'parsnip': 0.75, 'fennel': 0.31,
  'bok choy': 0.13, 'bean sprouts': 0.31, 'avocado': 1.60,
  'ginger': 0.80, 'scallion': 0.32, 'green onion': 0.32, 'spring onion': 0.32,
  'chili': 0.40, 'chilli': 0.40,
  
  // Fermented & Pickled Vegetables
  'kimchi': 0.15, 'sauerkraut': 0.19, 'pickles': 0.11, 'pickle': 0.11,
  'olives': 1.15, 'olive': 1.15, 'capers': 0.23, 'pickled ginger': 0.20,
  'jalapenos pickled': 0.28, 'sun dried tomatoes in oil': 2.13,

  // Fruits (calories per gram - raw)
  'apple': 0.52, 'banana': 0.89, 'orange': 0.47, 'lemon': 0.29, 'lime': 0.30, 'lime wedge': 0.30, 'lime wedges': 0.30, 'lemon wedge': 0.29,
  'grape': 0.69, 'grapes': 0.69, 'strawberry': 0.32, 'strawberries': 0.32,
  'blueberry': 0.57, 'blueberries': 0.57, 'raspberry': 0.52, 'raspberries': 0.52,
  'blackberry': 0.43, 'blackberries': 0.43, 'cranberry': 0.46,
  'mango': 0.60, 'pineapple': 0.50, 'papaya': 0.43, 'coconut': 3.54,
  'watermelon': 0.30, 'cantaloupe': 0.34, 'honeydew': 0.36, 'melon': 0.34,
  'peach': 0.39, 'nectarine': 0.44, 'plum': 0.46, 'apricot': 0.48,
  'cherry': 0.50, 'cherries': 0.50, 'kiwi': 0.61, 'pomegranate': 0.83,
  'pear': 0.57, 'fig': 0.74, 'date': 2.82, 'raisin': 2.99, 'prune': 2.40,
  'dried cranberry': 3.08, 'dried apricot': 2.41,

  // Oils & Fats (calories per gram)
  'oil': 8.84, 'olive oil': 8.84, 'vegetable oil': 8.84, 'canola oil': 8.84,
  'coconut oil': 8.62, 'sesame oil': 8.84, 'peanut oil': 8.84, 'sunflower oil': 8.84,
  'avocado oil': 8.84, 'grapeseed oil': 8.84,
  'lard': 9.02, 'shortening': 8.84, 'cooking spray': 8.00,

  // Pantry Items (calories per gram)
  'sugar': 3.87, 'white sugar': 3.87, 'brown sugar': 3.80, 'powdered sugar': 3.89,
  'honey': 3.04, 'maple syrup': 2.60, 'corn syrup': 2.86, 'agave': 3.10,
  'molasses': 2.90, 'treacle': 2.90,
  'salt': 0.00, 'pepper': 2.51, 'black pepper': 2.51, 'cayenne': 3.18,
  'paprika': 2.82, 'cumin': 3.75, 'turmeric': 3.12,
  'curry powder': 3.25, 'garam masala': 3.79, 'curry paste': 1.20,
  'taco seasoning': 3.00, 'fajita seasoning': 3.00, 'cajun seasoning': 2.80,
  'cinnamon': 2.47, 'nutmeg': 5.25, 'ginger powder': 3.35, 'cloves': 2.74,
  'oregano': 2.65, 'basil': 0.23, 'thyme': 1.01, 'rosemary': 1.31,
  'parsley': 0.36, 'cilantro': 0.23, 'fresh coriander': 0.23, 'coriander leaves': 0.23, 'coriander': 0.23, 'mint': 0.44, 'dill': 0.43, 'chives': 0.30,
  'coriander seeds': 2.98, 'ground coriander': 2.98,  // Seeds/powder are different from fresh
  'bay leaf': 3.13, 'sage': 3.15,
  'soy sauce': 0.53, 'fish sauce': 0.35, 'oyster sauce': 0.51, 'hoisin sauce': 2.20,
  'worcestershire sauce': 0.78, 'teriyaki sauce': 0.89,
  'vinegar': 0.18, 'balsamic vinegar': 0.88, 'rice vinegar': 0.18, 'apple cider vinegar': 0.22,
  'ketchup': 1.12, 'mustard': 0.66, 'mayonnaise': 6.80, 'mayo': 6.80,
  'hot sauce': 0.11, 'sriracha': 0.93, 'tabasco': 0.12,
  'tomato paste': 0.82, 'tomato sauce': 0.29, 'tomato passata': 0.24, 'passata': 0.24, 'marinara': 0.66, 'salsa': 0.36,
  'pesto': 4.00, 'hummus': 1.66, 'tahini': 5.95,
  'guacamole': 1.50, 'tzatziki': 0.94, 'aioli': 6.50, 'chimichurri': 2.00,
  'salsa verde': 0.30, 'tapenade': 1.95, 'baba ganoush': 1.30,
  
  // Dressings
  'ranch dressing': 4.50, 'ranch': 4.50, 'caesar dressing': 4.80, 'caesar': 4.80,
  'italian dressing': 2.00, 'vinaigrette': 2.90, 'balsamic dressing': 0.90,
  'blue cheese dressing': 4.70, 'thousand island': 3.50, 'french dressing': 2.70,
  'honey mustard dressing': 2.50, 'honey mustard': 2.50,
  
  // BBQ & Specialty Sauces
  'bbq sauce': 1.50, 'barbecue sauce': 1.50,
  'buffalo sauce': 0.45, 'wing sauce': 0.45,
  'chili garlic sauce': 0.80, 'sambal': 0.80, 'sambal oelek': 0.80,
  'peanut sauce': 2.30, 'satay sauce': 2.30,
  'sweet chili sauce': 2.20, 'plum sauce': 1.84,
  'duck sauce': 1.20, 'hoisin': 2.20,
  
  // International Sauces & Pastes
  'miso': 1.99, 'miso paste': 1.99, 'white miso': 1.99, 'red miso': 1.86,
  'gochujang': 1.95, 'gochugaru': 2.90,
  'harissa': 0.90, 'harissa paste': 0.90,
  'mirin': 2.25, 'sake': 1.34, 'rice wine': 1.34,
  'tamari': 0.60, 'coconut aminos': 0.47,
  'za atar': 3.05, 'zaatar': 3.05, 'dukkah': 5.20,
  'chipotle in adobo': 0.33, 'adobo sauce': 0.33,
  'enchilada sauce': 0.35, 'mole': 1.50,
  'green curry paste': 1.20, 'red curry paste': 1.20, 'yellow curry paste': 1.20,
  'massaman paste': 1.20, 'laksa paste': 1.50,
  'thai chili paste': 2.00, 'tom yum paste': 0.90,
  'stock': 0.03, 'broth': 0.03, 'chicken stock': 0.03, 'beef stock': 0.07,
  'vegetable stock': 0.03, 'bouillon': 1.70,
  'coconut milk': 2.30, 'light coconut milk': 0.45, 'coconut cream': 3.30,  // Note: light = ~45 kcal/100ml
  'baking powder': 0.53, 'baking soda': 0.00, 'yeast': 3.25,
  'cornstarch': 3.81, 'corn starch': 3.81, 'arrowroot': 3.57,
  'gelatin': 3.35, 'cocoa': 2.28, 'cocoa powder': 2.28,
  'chocolate': 5.46, 'dark chocolate': 5.98, 'milk chocolate': 5.35, 'white chocolate': 5.39,
  'chocolate chips': 4.79, 'vanilla': 2.88, 'vanilla extract': 2.88,
  'jam': 2.50, 'jelly': 2.50, 'preserves': 2.50, 'marmalade': 2.46,
  'peanut butter': 5.88, 'almond butter': 6.14, 'nutella': 5.41,
  'sunflower butter': 6.17, 'cashew butter': 5.87, 'tahini': 5.95,
  
  // Baking Mixes & Specialty Baking
  'cake mix': 4.00, 'brownie mix': 4.10, 'pancake mix': 3.50, 'waffle mix': 3.50,
  'muffin mix': 3.80, 'bread mix': 2.80, 'pizza dough': 2.66,
  'pie crust': 4.70, 'graham cracker crust': 4.50, 'cookie dough': 4.30,
  'brown rice syrup': 3.07, 'date syrup': 2.75, 'golden syrup': 3.10,
  'stevia': 0.00, 'monk fruit': 0.00, 'erythritol': 0.20, 'xylitol': 2.40,
  'cocoa butter': 8.84, 'coconut flour': 4.00, 'almond flour': 5.71,
  'tapioca flour': 3.58, 'tapioca starch': 3.58, 'potato starch': 3.33,
  'vital wheat gluten': 3.70,

  // Nuts & Seeds (calories per gram)
  'almond': 5.79, 'almonds': 5.79, 'peanut': 5.67, 'peanuts': 5.67,
  'walnut': 6.54, 'walnuts': 6.54, 'cashew': 5.53, 'cashews': 5.53,
  'pistachio': 5.60, 'pistachios': 5.60, 'pecan': 6.91, 'pecans': 6.91,
  'hazelnut': 6.28, 'hazelnuts': 6.28, 'macadamia': 7.18, 'brazil nut': 6.56,
  'pine nut': 6.73, 'pine nuts': 6.73, 'chestnut': 2.13,
  'sunflower seed': 5.84, 'sunflower seeds': 5.84, 'pumpkin seed': 5.59, 'pumpkin seeds': 5.59,
  'sesame seed': 5.73, 'sesame seeds': 5.73, 'chia seed': 4.86, 'chia seeds': 4.86,
  'flax seed': 5.34, 'flax seeds': 5.34, 'hemp seed': 5.53, 'hemp seeds': 5.53,
  'poppy seed': 5.25, 'poppy seeds': 5.25,

  // Legumes (calories per gram - cooked)
  'lentil': 1.16, 'lentils': 1.16, 'chickpea': 1.64, 'chickpeas': 1.64,
  'black bean': 1.32, 'black beans': 1.32, 'kidney bean': 1.27, 'kidney beans': 1.27,
  'pinto bean': 1.43, 'pinto beans': 1.43, 'navy bean': 1.40, 'navy beans': 1.40,
  'cannellini': 1.40, 'white bean': 1.39, 'white beans': 1.39,
  'edamame': 1.21, 'lima bean': 1.15, 'lima beans': 1.15,
  'refried beans': 0.90, 'baked beans': 0.94, 'fava beans': 0.88,
  'split peas': 1.16, 'mung beans': 1.05,

  // Canned Goods
  'canned tomatoes': 0.18, 'diced tomatoes': 0.18, 'crushed tomatoes': 0.32,
  'stewed tomatoes': 0.26, 'canned corn': 0.64, 'creamed corn': 0.72,
  'canned peas': 0.53, 'canned carrots': 0.25, 'canned green beans': 0.15,
  'cream of mushroom soup': 0.45, 'cream of chicken soup': 0.50,
  'chicken noodle soup': 0.30, 'tomato soup': 0.30, 'vegetable soup': 0.25,
  'canned pumpkin': 0.34, 'pumpkin puree': 0.34,
  
  // Snacks (calories per gram)
  'potato chips': 5.36, 'crisps': 5.36, 'pretzels': 3.80,
  'popcorn': 3.87, 'air popped popcorn': 3.87, 'butter popcorn': 4.99,
  'microwave popcorn': 4.50, 'kettle corn': 4.64,
  'rice cakes': 3.87, 'rice crackers': 3.93,
  'granola bar': 4.50, 'protein bar': 3.70, 'energy bar': 4.20,
  'trail mix': 4.62, 'mixed nuts': 6.07,
  'cheese puffs': 5.00, 'cheese crackers': 5.10,
  
  // Frozen Foods (calories per gram)
  'frozen pizza': 2.50, 'pizza': 2.66,
  'french fries': 1.50, 'fries': 1.50, 'frozen fries': 1.50, 'tater tots': 1.60,
  'hash browns': 1.77, 'frozen hash browns': 1.77,
  'chicken nuggets': 2.96, 'fish sticks': 2.20, 'fish fingers': 2.20,
  'veggie burger': 1.80, 'veggie patty': 1.80, 'impossible burger': 2.10, 'beyond burger': 2.21,
  'dumplings': 1.90, 'gyoza': 1.90, 'potstickers': 1.90,
  'spring rolls': 1.70, 'egg rolls': 1.80, 'samosa': 2.10,
  'frozen waffles': 2.91, 'frozen pancakes': 2.27,
  'ice cream': 2.07, 'gelato': 1.80, 'frozen yogurt': 1.27, 'sorbet': 0.96,

  // Beverages (calories per ml)
  'water': 0.00, 'coffee': 0.01, 'tea': 0.01, 'green tea': 0.01,
  'juice': 0.45, 'orange juice': 0.45, 'apple juice': 0.46, 'grape juice': 0.60,
  'soda': 0.41, 'cola': 0.42, 'beer': 0.43, 'wine': 0.83, 'red wine': 0.85,
  'white wine': 0.82, 'rose wine': 0.83, 'champagne': 0.76, 'sparkling wine': 0.76,
  'coconut water': 0.19, 'kombucha': 0.25,
  'sports drink': 0.26, 'gatorade': 0.26, 'energy drink': 0.45, 'red bull': 0.45,
  'smoothie': 0.50, 'protein shake': 0.65,
  'lemonade': 0.40, 'iced tea': 0.33, 'sweet tea': 0.36,
  'hot chocolate': 0.77, 'cocoa drink': 0.77,
  'almond milk': 0.15, 'oat milk': 0.43, 'soy milk': 0.33,
  'milkshake': 1.12, 'frappe': 0.95,
  'espresso': 0.03, 'latte': 0.42, 'cappuccino': 0.35, 'mocha': 0.55,
  'sparkling water': 0.00, 'tonic water': 0.35, 'club soda': 0.00,
  
  // Specialty & International Items
  'nori': 0.35, 'seaweed': 0.35, 'wakame': 0.45, 'kombu': 0.43,
  'mochi': 2.35, 'tofu skin': 2.00, 'yuba': 2.00,
  'tempura': 1.76, 'paneer': 2.65, 'halloumi': 3.21,
  'falafel': 3.33, 'falafel mix': 3.10,
  'couscous israeli': 1.12, 'pearl couscous': 1.12, 'orzo': 1.31,
  'polenta prepared': 0.70, 'grits prepared': 0.65,
  'tabbouleh': 1.57, 'fattoush': 0.90
};

const UNIT_CONVERSIONS = {
  // Volume to ml
  'cup': 240, 'cups': 240,
  'tbsp': 15, 'tablespoon': 15, 'tablespoons': 15,
  'tsp': 5, 'teaspoon': 5, 'teaspoons': 5,
  'ml': 1, 'milliliter': 1, 'milliliters': 1,
  'l': 1000, 'liter': 1000, 'litre': 1000, 'liters': 1000, 'litres': 1000,
  'fl oz': 29.57, 'fluid ounce': 29.57, 'fluid ounces': 29.57,
  'pint': 473, 'quart': 946, 'gallon': 3785,

  // Weight to grams
  'g': 1, 'gram': 1, 'grams': 1,
  'kg': 1000, 'kilogram': 1000, 'kilograms': 1000,
  'oz': 28.35, 'ounce': 28.35, 'ounces': 28.35,
  'lb': 453.6, 'lbs': 453.6, 'pound': 453.6, 'pounds': 453.6
};

const INGREDIENT_DENSITIES = {
  'flour': 0.53, 'sugar': 0.85, 'brown sugar': 0.83, 'powdered sugar': 0.48,
  // Rice: uncooked 0.85, cooked 0.66 g/ml - cooked is lighter due to water absorption
  'rice': 0.66, 'cooked rice': 0.66, 'white rice': 0.66, 'brown rice': 0.66,
  'uncooked rice': 0.85, 'dry rice': 0.85, 'raw rice': 0.85,
  // Pasta: uncooked 0.55, cooked 0.54 g/ml
  'pasta': 0.54, 'cooked pasta': 0.54, 'spaghetti': 0.54, 'penne': 0.54,
  'uncooked pasta': 0.55, 'dry pasta': 0.55,
  // Quinoa: cooked ~0.66, uncooked/dry ~0.75 g/ml
  'quinoa': 0.66, 'cooked quinoa': 0.66,
  'uncooked quinoa': 0.75, 'dry quinoa': 0.75, 'raw quinoa': 0.75,
  'oats': 0.35, 'butter': 0.91, 'oil': 0.92, 'olive oil': 0.92,
  'honey': 1.42, 'maple syrup': 1.37, 'milk': 1.03, 'cream': 1.01,
  'sour cream': 1.05, 'yogurt': 1.03, 'peanut butter': 1.09,
  'breadcrumbs': 0.45, 'cocoa': 0.42, 'cornstarch': 0.54,
  // Cheese: block/solid 1.05, shredded/grated 0.45 g/ml (much less dense due to air)
  'cheese': 0.45, 'shredded cheese': 0.45, 'grated cheese': 0.45,
  'cheddar': 0.45, 'mozzarella': 0.45, 'parmesan': 0.40,
  'shredded cheddar': 0.45, 'shredded mozzarella': 0.45, 'grated parmesan': 0.40,
  'block cheese': 1.05, 'cream cheese': 1.05, 'feta': 0.50,
  // Dairy alternatives
  'oat milk': 1.03, 'almond milk': 1.02, 'soy milk': 1.03, 'coconut milk': 1.02,
  'rice milk': 1.02, 'cashew milk': 1.02, 'oat cream': 1.00,
  // Sauces & condiments
  'soy sauce': 1.15, 'fish sauce': 1.10, 'oyster sauce': 1.20,
  'teriyaki sauce': 1.15, 'hoisin sauce': 1.20, 'sriracha': 1.10,
  'ketchup': 1.15, 'mustard': 1.05, 'mayonnaise': 0.94,
  'bbq sauce': 1.20, 'hot sauce': 1.05,
  'miso paste': 1.10, 'tahini': 1.00, 'hummus': 1.00,
  // Dressings
  'ranch': 1.00, 'caesar': 1.00, 'vinaigrette': 0.95,
  // Beverages
  'coconut water': 1.02, 'juice': 1.05, 'smoothie': 1.05,
  'default_solid': 0.75,
  'default_liquid': 1.00
};

const INGREDIENT_UNIT_GRAMS = {
  'olive oil': { tbsp: 13.5, tsp: 4.5, cup: 216 },
  'vegetable oil': { tbsp: 13.5, tsp: 4.5, cup: 216 },
  'coconut oil': { tbsp: 13.5, tsp: 4.5, cup: 218 },
  'sesame oil': { tbsp: 13.5, tsp: 4.5, cup: 216 },
  'oil': { tbsp: 13.5, tsp: 4.5, cup: 216 },
  'butter': { tbsp: 14, tsp: 4.7, cup: 227 },
  'ghee': { tbsp: 13, tsp: 4.3, cup: 205 },
  'flour': { tbsp: 8, tsp: 2.6, cup: 120 },
  'whole wheat flour': { tbsp: 8, tsp: 2.6, cup: 120 },
  'almond flour': { tbsp: 7, tsp: 2.3, cup: 96 },
  'coconut flour': { tbsp: 8, tsp: 2.5, cup: 112 },
  'sugar': { tbsp: 12.5, tsp: 4.2, cup: 200 },
  'brown sugar': { tbsp: 12, tsp: 4, cup: 200 },
  'powdered sugar': { tbsp: 8, tsp: 2.5, cup: 120 },
  'icing sugar': { tbsp: 8, tsp: 2.5, cup: 120 },
  'honey': { tbsp: 21, tsp: 7, cup: 340 },
  'maple syrup': { tbsp: 20, tsp: 6.7, cup: 315 },
  'corn syrup': { tbsp: 21, tsp: 7, cup: 340 },
  'agave': { tbsp: 21, tsp: 7, cup: 330 },
  'molasses': { tbsp: 20, tsp: 6.7, cup: 328 },
  'milk': { tbsp: 15, tsp: 5, cup: 245, ml: 1.03 },
  'whole milk': { tbsp: 15, tsp: 5, cup: 245 },
  'skim milk': { tbsp: 15, tsp: 5, cup: 245 },
  'cream': { tbsp: 15, tsp: 5, cup: 240 },
  'heavy cream': { tbsp: 15, tsp: 5, cup: 240 },
  'sour cream': { tbsp: 15, tsp: 5, cup: 240 },
  'yogurt': { tbsp: 15, tsp: 5, cup: 245 },
  'greek yogurt': { tbsp: 17, tsp: 5.5, cup: 280 },
  'cream cheese': { tbsp: 14.5, tsp: 5, cup: 232 },
  'oat milk': { tbsp: 15, tsp: 5, cup: 245 },
  'almond milk': { tbsp: 15, tsp: 5, cup: 245 },
  'soy milk': { tbsp: 15, tsp: 5, cup: 245 },
  'coconut milk': { tbsp: 15, tsp: 5, cup: 240 },
  'coconut cream': { tbsp: 15, tsp: 5, cup: 240 },
  'rice': { cup: 185 },
  'brown rice': { cup: 185 },
  'quinoa': { cup: 170 },
  'oats': { cup: 80 },
  'rolled oats': { cup: 80 },
  'pasta': { cup: 105 },
  'breadcrumbs': { cup: 108, tbsp: 7 },
  'panko': { cup: 60, tbsp: 4 },
  'cornstarch': { tbsp: 8, tsp: 2.7, cup: 128 },
  'cornflour': { tbsp: 8, tsp: 2.7, cup: 128 },
  'cocoa': { tbsp: 5, tsp: 1.8, cup: 86 },
  'cocoa powder': { tbsp: 5, tsp: 1.8, cup: 86 },
  'baking powder': { tbsp: 14, tsp: 4.6 },
  'baking soda': { tbsp: 14, tsp: 4.6 },
  'salt': { tbsp: 18, tsp: 6 },
  'pepper': { tbsp: 6.9, tsp: 2.3 },
  'cinnamon': { tbsp: 7.8, tsp: 2.6 },
  'cumin': { tbsp: 6.5, tsp: 2.2 },
  'paprika': { tbsp: 6.8, tsp: 2.3 },
  'turmeric': { tbsp: 6.8, tsp: 2.3 },
  'garam masala': { tbsp: 6.2, tsp: 2.1 },
  'curry powder': { tbsp: 6.3, tsp: 2.1 },
  'chili powder': { tbsp: 8, tsp: 2.7 },
  'chili flakes': { tbsp: 5, tsp: 1.7 },
  'red pepper flakes': { tbsp: 5, tsp: 1.7 },
  'garlic powder': { tbsp: 10, tsp: 3.1 },
  'onion powder': { tbsp: 7, tsp: 2.4 },
  'oregano': { tbsp: 3, tsp: 1 },
  'basil': { tbsp: 2.5, tsp: 0.8 },
  'thyme': { tbsp: 2.7, tsp: 0.9 },
  'rosemary': { tbsp: 2, tsp: 0.7 },
  'parsley': { tbsp: 3.8, tsp: 1.3 },
  'cilantro': { tbsp: 1, tsp: 0.3 },
  'dill': { tbsp: 0.9, tsp: 0.3 },
  'nutmeg': { tbsp: 7, tsp: 2.2 },
  'vanilla extract': { tbsp: 13, tsp: 4.2 },
  'vanilla': { tbsp: 13, tsp: 4.2 },
  'soy sauce': { tbsp: 16, tsp: 5.3, cup: 255 },
  'fish sauce': { tbsp: 18, tsp: 6, cup: 288 },
  'oyster sauce': { tbsp: 18, tsp: 6 },
  'worcestershire': { tbsp: 17, tsp: 5.7 },
  'vinegar': { tbsp: 15, tsp: 5, cup: 240 },
  'lemon juice': { tbsp: 15, tsp: 5, cup: 244 },
  'lime juice': { tbsp: 15, tsp: 5, cup: 244 },
  'tomato paste': { tbsp: 16, tsp: 5.3 },
  'ketchup': { tbsp: 17, tsp: 5.7, cup: 274 },
  'mustard': { tbsp: 15, tsp: 5 },
  'mayonnaise': { tbsp: 14, tsp: 4.7, cup: 220 },
  'peanut butter': { tbsp: 16, tsp: 5.3, cup: 258 },
  'almond butter': { tbsp: 16, tsp: 5.3 },
  'tahini': { tbsp: 15, tsp: 5, cup: 240 },
  'pesto': { tbsp: 16, tsp: 5 },
  'sriracha': { tbsp: 18, tsp: 6 },
  'hot sauce': { tbsp: 15, tsp: 5 },
  'bbq sauce': { tbsp: 17, tsp: 5.7 },
  'hoisin sauce': { tbsp: 16, tsp: 5.3 },
  'teriyaki sauce': { tbsp: 18, tsp: 6 },
  'miso paste': { tbsp: 17, tsp: 5.7 },
  'jam': { tbsp: 20, tsp: 6.7 },
  'jelly': { tbsp: 20, tsp: 6.7 },
  'marmalade': { tbsp: 20, tsp: 6.7 },
  'cheese': { cup: 113, tbsp: 7 },
  'cheddar': { cup: 113, tbsp: 7 },
  'mozzarella': { cup: 113, tbsp: 7 },
  'parmesan': { cup: 100, tbsp: 5 },
  'feta': { cup: 150 },
  'ricotta': { cup: 250 },
  'cottage cheese': { cup: 225 },
  'nuts': { cup: 140 },
  'almonds': { cup: 140 },
  'walnuts': { cup: 120 },
  'cashews': { cup: 140 },
  'peanuts': { cup: 145 },
  'pecans': { cup: 110 },
  'pistachios': { cup: 120 },
  'pine nuts': { cup: 135 },
  'chia seeds': { tbsp: 12, tsp: 4, cup: 180 },
  'flax seeds': { tbsp: 10, tsp: 3.3, cup: 155 },
  'flaxseed': { tbsp: 10, tsp: 3.3, cup: 155 },
  'sesame seeds': { tbsp: 9, tsp: 3, cup: 144 },
  'sunflower seeds': { cup: 140 },
  'pumpkin seeds': { cup: 130 },
  'hemp seeds': { tbsp: 10, tsp: 3.3 },
  'protein powder': { scoop: 30, tbsp: 8, cup: 120 },
  'whey protein': { scoop: 30, tbsp: 8, cup: 120 },
  'water': { cup: 240, tbsp: 15, tsp: 5, ml: 1 },
  'broth': { cup: 240, ml: 1 },
  'stock': { cup: 240, ml: 1 },
  'juice': { cup: 248, ml: 1.04 },
  'orange juice': { cup: 248 },
  'apple juice': { cup: 248 },
  'wine': { cup: 240, ml: 1 },
  'beer': { cup: 240, ml: 1 },
  'chocolate chips': { cup: 168 },
  'raisins': { cup: 145 },
  'dried cranberries': { cup: 120 },
  'shredded coconut': { cup: 85 },
  'coconut flakes': { cup: 85 },
  'chickpeas': { cup: 164 },
  'black beans': { cup: 172 },
  'kidney beans': { cup: 177 },
  'lentils': { cup: 192 },
  'canned tomatoes': { cup: 240 },
  'diced tomatoes': { cup: 240 },
  'crushed tomatoes': { cup: 240 },
  'tomato sauce': { cup: 245 },
  'passata': { cup: 250 },
  'applesauce': { cup: 244 },
  'hummus': { tbsp: 15, cup: 246 },
  'guacamole': { tbsp: 15, cup: 230 },
  'salsa': { tbsp: 16, cup: 260 },
  'condensed milk': { tbsp: 19, cup: 306 },
  'sweetened condensed milk': { tbsp: 19, cup: 306 },
  'evaporated milk': { tbsp: 15, cup: 252 },
  'spinach': { cup: 30, tbsp: 2 },
  'baby spinach': { cup: 30, tbsp: 2 },
  'kale': { cup: 35, tbsp: 2 },
  'arugula': { cup: 20, tbsp: 1.5 },
  'lettuce': { cup: 35, tbsp: 2 },
  'romaine': { cup: 35, tbsp: 2 },
  'cabbage': { cup: 70, tbsp: 5 },
  'mixed greens': { cup: 30, tbsp: 2 },
  'bean sprouts': { cup: 50 },
  'fresh herbs': { cup: 15, tbsp: 1 },
  'coriander': { tbsp: 1, tsp: 0.3, cup: 16 },
  'fresh basil': { cup: 15, tbsp: 1 },
  'fresh mint': { cup: 15, tbsp: 1 },
  'broccoli': { cup: 91 },
  'broccoli florets': { cup: 71 },
  'cauliflower': { cup: 100 },
  'mushroom': { cup: 70 },
  'mushrooms': { cup: 70 },
  'diced tomato': { cup: 180 },
  'cherry tomatoes': { cup: 150 },
  'corn': { cup: 154 },
  'frozen peas': { cup: 134 },
  'peas': { cup: 134 },
  'green beans': { cup: 100 },
  'diced onion': { cup: 160 },
  'diced carrot': { cup: 128 },
  'shredded carrot': { cup: 110 },
  'diced celery': { cup: 100 },
  'diced potato': { cup: 150 },
  'mashed potato': { cup: 210 },
  'grated ginger': { tbsp: 6, tsp: 2 },
  'minced garlic': { tbsp: 9.4, tsp: 3.1 },
  'tomato passata': { cup: 250 },
  'canned coconut milk': { cup: 240 },
  'light coconut milk': { cup: 240 },
};

const INGREDIENT_UNIT_GRAMS_SORTED_KEYS = Object.keys(INGREDIENT_UNIT_GRAMS).sort((a, b) => b.length - a.length);

// PIECE_WEIGHTS: Realistic per-unit weights in grams
// These are applied when ingredients specify counts (pieces, fillets, etc.) without explicit weight
const PIECE_WEIGHTS = {
  // Eggs
  'egg': 50, 'eggs': 50, 'egg white': 33, 'egg yolk': 17,
  
  // Vegetables
  'onion': 150, 'garlic clove': 5, 'clove': 5, 'garlic': 5,
  'tomato': 150, 'cherry tomato': 15, 'potato': 170, 'sweet potato': 200,
  'carrot': 70, 'celery stalk': 40, 'celery': 40,
  'bell pepper': 150, 'pepper': 150, 'jalapeño': 15, 'jalapeno': 15,
  'mushroom': 20, 'broccoli floret': 30, 'cauliflower floret': 25,
  'corn cob': 150, 'corn on cob': 150,
  
  // Fruits
  'apple': 180, 'banana': 120, 'orange': 150, 'lemon': 60, 'lime': 45,
  // Avocado: use EDIBLE portion (~60g for 0.5 small), not whole fruit weight
  'avocado': 150, 'small avocado': 100, 'half avocado': 75, 'large avocado': 200,
  'cucumber': 300, 'zucchini': 200, 'peach': 150,
  'pear': 180, 'plum': 65, 'apricot': 35, 'mango': 200, 'kiwi': 75,
  'strawberry': 12, 'grape': 5, 'cherry': 8, 'raspberry': 5, 'blueberry': 1.5,
  
  // Poultry - USDA average raw trimmed weights (reduced to prevent protein overestimation)
  'chicken breast': 130, 'chicken thigh': 90, 'chicken drumstick': 75,  // Raw boneless portions
  'chicken leg': 160, 'chicken wing': 60, 'chicken tender': 30,
  'turkey breast': 350, 'turkey thigh': 280, 'turkey drumstick': 200,
  'duck breast': 225, 'duck leg': 200,
  
  // Fish & Seafood - USDA average raw fillet weights (reduced to prevent protein overestimation)
  'salmon fillet': 140, 'salmon': 140, 'salmon steak': 160,  // Typical portion fillet
  'tuna steak': 140, 'tuna fillet': 140, 'tuna': 140,
  'cod fillet': 120, 'cod': 120,
  'tilapia fillet': 115, 'tilapia': 115,
  'halibut fillet': 175, 'halibut': 175,
  'trout fillet': 140, 'trout': 140,
  'sea bass fillet': 150, 'sea bass': 150, 'bass': 150,
  'snapper fillet': 150, 'snapper': 150,
  'mahi mahi fillet': 170, 'mahi mahi': 170, 'mahi': 170,
  'swordfish steak': 200, 'swordfish': 200,
  'shrimp': 10, 'prawn': 15, 'large shrimp': 20, 'jumbo shrimp': 30,
  'scallop': 20, 'large scallop': 35,
  'lobster tail': 140, 'crab leg': 100,
  'oyster': 15, 'clam': 20, 'mussel': 15,
  'fillet': 170, // Generic fish fillet fallback
  
  // Beef - USDA average raw trimmed weights (reduced to prevent protein overestimation)
  'steak': 170, 'beef steak': 170, 'ribeye': 225, 'sirloin': 170,  // Typical serving portions
  'filet mignon': 150, 't-bone': 300, 'new york strip': 200,
  'beef patty': 90, 'hamburger patty': 90, 'burger patty': 90,  // Pre-cooked weight
  'beef tenderloin': 200, 'beef medallion': 85,
  'meatball': 30, 'beef meatball': 30,
  
  // Pork - USDA average raw trimmed weights (reduced to prevent protein overestimation)
  'pork chop': 120, 'pork loin': 140, 'pork tenderloin': 280,  // Typical serving portions
  'pork shoulder': 170, 'pork belly': 150,
  'bacon strip': 15, 'bacon slice': 15, 'bacon rasher': 25,
  'sausage': 70, 'pork sausage': 70, 'italian sausage': 100,
  'breakfast sausage': 45, 'sausage link': 45, 'sausage patty': 55,
  'hot dog': 45, 'frankfurter': 45,
  'ham slice': 30, 'ham steak': 170,
  'pork rib': 100, 'spare rib': 80, 'baby back rib': 60,
  
  // Lamb
  'lamb chop': 100, 'lamb loin chop': 100, 'lamb rib': 80,
  'lamb shank': 350, 'lamb leg': 200,
  
  // Bread & Bakery
  // Bread slices - size-specific weights
  'slice': 35, 'bread slice': 35, 'toast': 35,  // Generic thin sandwich bread
  'thin slice': 25, 'thin bread': 25,
  'large slice': 70, 'lg slice': 70, 'thick slice': 70,
  'sourdough slice': 75, 'sourdough': 75, 'artisan slice': 70,
  'ciabatta slice': 60, 'baguette slice': 40,
  'texas toast': 55, 'thick toast': 55,
  'bagel': 100, 'english muffin': 60, 'muffin': 115, 'croissant': 65,
  'roll': 50, 'dinner roll': 35, 'hamburger bun': 45, 'hot dog bun': 40,
  'tortilla': 45, 'flour tortilla': 45, 'corn tortilla': 25,
  'wrap': 65, 'wholemeal wrap': 65, 'taco shell': 13,
  'pita': 60, 'naan': 90, 'flatbread': 70,
  'waffle': 75, 'pancake': 75, 'crepe': 50,
  'frozen waffle': 35, 'frozen pancake': 40,
  
  // Deli Meats (per slice)
  'deli turkey': 28, 'turkey slice': 28, 'turkey slices': 28,
  'deli ham': 28, 'ham slice': 28, 'deli chicken': 28,
  'prosciutto': 15, 'prosciutto slice': 15,
  'pancetta': 15, 'pancetta slice': 15,
  'salami': 10, 'salami slice': 10,
  'pepperoni': 3, 'pepperoni slice': 3,
  'pastrami': 28, 'pastrami slice': 28,
  
  // Frozen Foods & Prepared Items
  'chicken nugget': 18, 'nugget': 18, 'chicken nuggets': 18,
  'fish stick': 28, 'fish finger': 28, 'fish sticks': 28, 'fish fingers': 28,
  'dumpling': 25, 'dumplings': 25, 'gyoza': 25, 'potsticker': 25, 'potstickers': 25,
  'spring roll': 25, 'egg roll': 45, 'samosa': 50,
  'veggie burger': 113, 'veggie patty': 113, 'beyond burger': 113, 'impossible burger': 113,
  'tater tot': 10, 'tater tots': 10,
  'pizza slice': 107, 'frozen pizza slice': 107,
  
  // Snacks
  'granola bar': 30, 'protein bar': 50, 'energy bar': 45,
  'rice cake': 9, 'rice cakes': 9,
  'pretzel': 5, 'pretzel rod': 10,
  
  // Cheese (per slice/portion/wedge)
  // Hard cheeses: default to 10g (grated topping) unless explicitly slice/block/chunk
  'cheese slice': 21, 'american cheese': 21, 'swiss slice': 28,
  'cheddar slice': 28, 'provolone slice': 23,
  'parmesan': 10, 'parmigiano': 10, 'parmigiano reggiano': 10, 'pecorino': 10,
  'parmesan slice': 28, 'parmesan block': 30, 'parmesan chunk': 25,
  'feta': 28, 'goat cheese': 28, 'blue cheese': 28, 'brie': 30, 'camembert': 30,
  'mozzarella ball': 125, 'burrata': 125,
  
  // Ice Cream & Frozen Desserts
  'scoop': 65, 'ice cream scoop': 65, 'gelato scoop': 70,
  
  // Supplements
  'protein powder': 30, 'whey protein': 30, 'whey': 30, 'protein shake': 30, 'casein': 30,
  
  // International Items
  'wonton': 8, 'wonton wrapper': 8,
  'rice paper': 5, 'spring roll wrapper': 12,
  'nori sheet': 2.5, 'nori': 2.5,
  'falafel': 17, 'falafel ball': 17,
  'mochi': 45,
  
  // Canned items (per typical serving/piece)
  'anchovy': 4, 'anchovy fillet': 4,
  'olive': 4, 'olives': 4,
  'caper': 1,
  'pickle': 35, 'pickle spear': 30, 'gherkin': 15,
  
  // Syrups, honey, drizzles (per serving/drizzle)
  // Default to 1 tsp (~7g) for "piece", only use tbsp (~21g) if explicitly stated
  'honey': 7, 'hot honey': 7, 'maple syrup': 7, 'agave': 7,
  'caramel': 10, 'chocolate sauce': 15, 'syrup': 10,
  
  // Vegetable portions (when listed as "piece" - reasonable serving, not whole)
  'cabbage': 100, 'green cabbage': 100, 'red cabbage': 100, 'napa cabbage': 100,
  'lettuce': 50, 'romaine': 50, 'iceberg lettuce': 50,
  'kale': 30, 'spinach': 30, 'arugula': 20, 'mixed greens': 40,
  
  // Zest items
  'lemon zest': 6, 'lime zest': 4, 'orange zest': 6, 'zest': 5,
  
  // Aromatics & small ingredients (per piece)
  'ginger': 10, 'fresh ginger': 10, 'ginger root': 15,
  'lemongrass': 15, 'galangal': 15,
  
  // Seeds & sprinkles (per "piece" = small serving/sprinkle)
  'sesame seeds': 5, 'sesame': 5, 'chia seeds': 5, 'chia': 5,
  'flax seeds': 5, 'flaxseed': 5, 'hemp seeds': 5,
  'poppy seeds': 3, 'sunflower seeds': 10, 'pumpkin seeds': 10,
  
  // Grains when listed as "piece" (= 1 serving)
  'rice': 150, 'white rice': 150, 'brown rice': 150, 'basmati': 150,
  'cooked rice': 150, 'quinoa': 100, 'couscous': 100,
  
  // Generic fallbacks (use sparingly)
  'strip': 15, 'piece': 100 // Increased generic piece to 100g as safer default
};

// Herbs & Garnishes - these should default to 3-5g when listed as "1 piece"
const HERB_GARNISH_KEYWORDS = [
  'coriander', 'cilantro', 'parsley', 'basil', 'mint', 'dill', 'chives',
  'thyme', 'rosemary', 'oregano', 'sage', 'tarragon', 'chervil', 'marjoram',
  'bay leaf', 'bay leaves', 'lemongrass', 'kaffir lime', 'curry leaves',
  'spring onion', 'green onion', 'scallion', 'microgreens', 'sprouts',
  'garnish', 'herb', 'herbs', 'fresh herb'
];
const HERB_DEFAULT_WEIGHT = 5; // grams

// Seasonings - should use tsp/tbsp weights, not vegetable weights
// These get special handling when unit is empty
const SEASONING_KEYWORDS = [
  'salt', 'pepper', 'black pepper', 'white pepper', 'seasoning', 'spice',
  'paprika', 'cumin', 'turmeric', 'cinnamon', 'nutmeg', 'cayenne', 
  'curry powder', 'garam masala', 'chili powder', 'garlic powder', 
  'onion powder', 'oregano', 'thyme', 'rosemary', 'basil', 'parsley',
  'coriander powder', 'ground coriander', 'ground cumin', 'mixed spice',
  'allspice', 'cardamom', 'clove', 'cloves', 'star anise', 'bay leaf'
];
const SEASONING_DEFAULT_WEIGHT = 3; // ~1 tsp = 3g for most spices
const PINCH_WEIGHT = 0.3; // A pinch is ~0.3g (1/16 tsp)
const DASH_WEIGHT = 0.6; // A dash is ~0.6g (1/8 tsp)

// USDA FoodData Central lookup cache (frontend)
const usdaNutritionCache = {};

// MACRO DATABASE - protein, fat, carbs per 100g for key ingredients
// Used as fallback when USDA validation fails
const MACRO_DATABASE = {
  // Proteins (per 100g cooked - standard reference values)
  'chicken breast': { cal: 165, protein: 31, fat: 3.6, carbs: 0 },
  'chicken': { cal: 165, protein: 31, fat: 3.6, carbs: 0 },
  'chicken thigh': { cal: 177, protein: 20, fat: 10, carbs: 0 },  // Raw boneless
  'beef': { cal: 250, protein: 26, fat: 15, carbs: 0 },
  'ground beef': { cal: 250, protein: 26, fat: 15, carbs: 0 },
  'pork': { cal: 242, protein: 27, fat: 14, carbs: 0 },
  'salmon': { cal: 208, protein: 20, fat: 13, carbs: 0 },
  'salmon fillet': { cal: 208, protein: 20, fat: 13, carbs: 0 },
  'tuna': { cal: 132, protein: 28, fat: 1, carbs: 0 },
  'cod': { cal: 82, protein: 18, fat: 0.7, carbs: 0 },
  'shrimp': { cal: 99, protein: 24, fat: 0.3, carbs: 0 },
  'egg': { cal: 155, protein: 13, fat: 11, carbs: 1.1 },
  'turkey': { cal: 170, protein: 20, fat: 10, carbs: 0 },  // Raw ground/mince
  'turkey mince': { cal: 170, protein: 20, fat: 10, carbs: 0 },  // Raw ground turkey
  'ground turkey': { cal: 170, protein: 20, fat: 10, carbs: 0 },
  'turkey breast': { cal: 104, protein: 24, fat: 0.7, carbs: 0 },  // Raw boneless skinless
  'tofu': { cal: 76, protein: 8, fat: 4.8, carbs: 1.9 },
  
  // Dairy (per 100g) - macros verified to match calories via (P×4)+(C×4)+(F×9)
  'milk': { cal: 42, protein: 3.4, fat: 1, carbs: 5 },
  'whole milk': { cal: 61, protein: 3.2, fat: 3.3, carbs: 4.8 },
  'skim milk': { cal: 34, protein: 3.4, fat: 0.1, carbs: 5 },
  'almond milk': { cal: 15, protein: 0.6, fat: 1.1, carbs: 0.3 },
  'oat milk': { cal: 43, protein: 1, fat: 1.5, carbs: 7 },
  'soy milk': { cal: 33, protein: 2.9, fat: 1.6, carbs: 1.2 },
  'coconut milk beverage': { cal: 19, protein: 0, fat: 2, carbs: 0.5 },
  'cheese': { cal: 402, protein: 25, fat: 33, carbs: 1.3 },
  'cheddar': { cal: 403, protein: 25, fat: 33, carbs: 1.3 },
  'cheddar cheese': { cal: 403, protein: 25, fat: 33, carbs: 1.3 },
  'mozzarella': { cal: 280, protein: 28, fat: 17, carbs: 3.1 },
  'mozzarella cheese': { cal: 280, protein: 28, fat: 17, carbs: 3.1 },
  'parmesan': { cal: 431, protein: 38, fat: 29, carbs: 4.1 },
  'parmesan cheese': { cal: 431, protein: 38, fat: 29, carbs: 4.1 },
  'feta': { cal: 264, protein: 14, fat: 21, carbs: 4.1 },
  'feta cheese': { cal: 264, protein: 14, fat: 21, carbs: 4.1 },
  'cream cheese': { cal: 342, protein: 6, fat: 34, carbs: 3 },  // Carbs adjusted for formula
  'cottage cheese': { cal: 98, protein: 11, fat: 4.3, carbs: 3.4 },
  'greek yogurt': { cal: 97, protein: 9, fat: 5, carbs: 3.6 },
  'yogurt': { cal: 59, protein: 3.5, fat: 3, carbs: 4.7 },  // Fat adjusted for formula
  'sour cream': { cal: 193, protein: 2.4, fat: 18, carbs: 4.6 },  // Fat adjusted for formula
  'cream': { cal: 340, protein: 2, fat: 36, carbs: 2 },  // Carbs adjusted for formula
  'heavy cream': { cal: 340, protein: 2, fat: 36, carbs: 2 },
  'whipping cream': { cal: 340, protein: 2, fat: 36, carbs: 2 },
  'half and half': { cal: 131, protein: 3, fat: 11, carbs: 4.3 },  // Fat adjusted for formula
  'butter': { cal: 717, protein: 0.9, fat: 79, carbs: 0.1 },  // Fixed fat from 81 to 79
  
  // Grains & Carbs (per 100g) — defaults to COOKED values
  // Use "dry/uncooked/raw" prefix entries for dry nutrition
  'rice': { cal: 130, protein: 2.7, fat: 0.3, carbs: 28 },
  'white rice': { cal: 130, protein: 2.7, fat: 0.3, carbs: 28 },
  'basmati': { cal: 130, protein: 2.7, fat: 0.3, carbs: 28 },
  'basmati rice': { cal: 130, protein: 2.7, fat: 0.3, carbs: 28 },
  'jasmine rice': { cal: 130, protein: 2.7, fat: 0.3, carbs: 28 },
  'brown rice': { cal: 123, protein: 2.7, fat: 1, carbs: 26 },
  'cooked rice': { cal: 130, protein: 2.7, fat: 0.3, carbs: 28 },
  'uncooked rice': { cal: 365, protein: 7, fat: 0.7, carbs: 80 },
  'dry rice': { cal: 365, protein: 7, fat: 0.7, carbs: 80 },
  'raw rice': { cal: 365, protein: 7, fat: 0.7, carbs: 80 },
  'pasta': { cal: 131, protein: 5, fat: 1.1, carbs: 25 },
  'spaghetti': { cal: 131, protein: 5, fat: 1.1, carbs: 25 },
  'penne': { cal: 131, protein: 5, fat: 1.1, carbs: 25 },
  'fettuccine': { cal: 131, protein: 5, fat: 1.1, carbs: 25 },
  'macaroni': { cal: 131, protein: 5, fat: 1.1, carbs: 25 },
  'linguine': { cal: 131, protein: 5, fat: 1.1, carbs: 25 },
  'noodle': { cal: 131, protein: 5, fat: 1.1, carbs: 25 },
  'cooked pasta': { cal: 131, protein: 5, fat: 1.1, carbs: 25 },
  'uncooked pasta': { cal: 371, protein: 13, fat: 1.5, carbs: 75 },
  'dry pasta': { cal: 371, protein: 13, fat: 1.5, carbs: 75 },
  'dried pasta': { cal: 371, protein: 13, fat: 1.5, carbs: 75 },
  'raw pasta': { cal: 371, protein: 13, fat: 1.5, carbs: 75 },
  'quinoa': { cal: 120, protein: 4.4, fat: 1.9, carbs: 21 },
  'cooked quinoa': { cal: 120, protein: 4.4, fat: 1.9, carbs: 21 },
  'uncooked quinoa': { cal: 368, protein: 14, fat: 6, carbs: 64 },
  'dry quinoa': { cal: 368, protein: 14, fat: 6, carbs: 64 },
  'raw quinoa': { cal: 368, protein: 14, fat: 6, carbs: 64 },
  'bread': { cal: 265, protein: 9, fat: 3.2, carbs: 49 },
  'flour': { cal: 364, protein: 10, fat: 1, carbs: 76 },
  'oats': { cal: 68, protein: 2.4, fat: 1.4, carbs: 12 },
  'oat': { cal: 68, protein: 2.4, fat: 1.4, carbs: 12 },
  'rolled oats': { cal: 68, protein: 2.4, fat: 1.4, carbs: 12 },
  'oatmeal': { cal: 68, protein: 2.4, fat: 1.4, carbs: 12 },
  'dry oats': { cal: 389, protein: 17, fat: 7, carbs: 66 },
  'uncooked oats': { cal: 389, protein: 17, fat: 7, carbs: 66 },
  'raw oats': { cal: 389, protein: 17, fat: 7, carbs: 66 },
  'dry rolled oats': { cal: 389, protein: 17, fat: 7, carbs: 66 },
  
  // Vegetables (per 100g raw)
  'broccoli': { cal: 34, protein: 2.8, fat: 0.4, carbs: 7 },
  'broccoli florets': { cal: 35, protein: 2.4, fat: 0.3, carbs: 5.2 },
  'sweet potato': { cal: 86, protein: 1.6, fat: 0.1, carbs: 20 },
  'potato': { cal: 77, protein: 2, fat: 0.1, carbs: 17 },
  'carrot': { cal: 41, protein: 0.9, fat: 0.2, carbs: 10 },
  'onion': { cal: 40, protein: 1.1, fat: 0.1, carbs: 9 },
  'garlic': { cal: 149, protein: 6.4, fat: 0.5, carbs: 33 },
  'tomato': { cal: 18, protein: 0.9, fat: 0.2, carbs: 3.9 },
  'capsicum': { cal: 31, protein: 1, fat: 0.3, carbs: 6 },
  'red capsicum': { cal: 31, protein: 1, fat: 0.3, carbs: 6 },
  'bell pepper': { cal: 31, protein: 1, fat: 0.3, carbs: 6 },
  'spinach': { cal: 23, protein: 2.9, fat: 0.4, carbs: 3.6 },
  'zucchini': { cal: 17, protein: 1.2, fat: 0.3, carbs: 3.1 },
  'mushroom': { cal: 22, protein: 3.1, fat: 0.3, carbs: 3.3 },
  'corn': { cal: 86, protein: 3.2, fat: 1.2, carbs: 19 },
  'peas': { cal: 81, protein: 5.4, fat: 0.4, carbs: 14 },
  'pea': { cal: 81, protein: 5.4, fat: 0.4, carbs: 14 },
  'green peas': { cal: 81, protein: 5.4, fat: 0.4, carbs: 14 },
  'frozen peas': { cal: 81, protein: 5.4, fat: 0.4, carbs: 14 },
  'garden peas': { cal: 81, protein: 5.4, fat: 0.4, carbs: 14 },
  'sweet peas': { cal: 81, protein: 5.4, fat: 0.4, carbs: 14 },
  'snow peas': { cal: 42, protein: 2.8, fat: 0.2, carbs: 7.6 },
  'sugar snap peas': { cal: 42, protein: 2.8, fat: 0.2, carbs: 7.6 },
  'snap peas': { cal: 42, protein: 2.8, fat: 0.2, carbs: 7.6 },
  'asparagus': { cal: 20, protein: 2.2, fat: 0.1, carbs: 3.9 },
  'cucumber': { cal: 15, protein: 0.7, fat: 0.1, carbs: 3.6 },
  'baby spinach': { cal: 23, protein: 2.9, fat: 0.4, carbs: 3.6 },
  'lettuce': { cal: 15, protein: 1.4, fat: 0.2, carbs: 2.9 },
  'romaine': { cal: 17, protein: 1.2, fat: 0.3, carbs: 3.3 },
  'celery': { cal: 14, protein: 0.7, fat: 0.2, carbs: 3 },
  'cabbage': { cal: 25, protein: 1.3, fat: 0.1, carbs: 5.8 },
  'green beans': { cal: 31, protein: 1.8, fat: 0.1, carbs: 7 },
  'eggplant': { cal: 25, protein: 1, fat: 0.2, carbs: 6 },
  'ginger': { cal: 80, protein: 1.8, fat: 0.8, carbs: 18 },
  
  // Fruits (per 100g)
  'avocado': { cal: 160, protein: 2, fat: 15, carbs: 9 },
  'banana': { cal: 89, protein: 1.1, fat: 0.3, carbs: 23 },
  'apple': { cal: 52, protein: 0.3, fat: 0.2, carbs: 14 },
  'orange': { cal: 47, protein: 0.9, fat: 0.1, carbs: 12 },
  'strawberry': { cal: 32, protein: 0.7, fat: 0.3, carbs: 7.7 },
  'strawberries': { cal: 32, protein: 0.7, fat: 0.3, carbs: 7.7 },
  'blueberry': { cal: 57, protein: 0.7, fat: 0.3, carbs: 14.5 },
  'blueberries': { cal: 57, protein: 0.7, fat: 0.3, carbs: 14.5 },
  'raspberry': { cal: 52, protein: 1.2, fat: 0.7, carbs: 12 },
  'raspberries': { cal: 52, protein: 1.2, fat: 0.7, carbs: 12 },
  'blackberry': { cal: 43, protein: 1.4, fat: 0.5, carbs: 10 },
  'blackberries': { cal: 43, protein: 1.4, fat: 0.5, carbs: 10 },
  'grape': { cal: 69, protein: 0.7, fat: 0.2, carbs: 18 },
  'grapes': { cal: 69, protein: 0.7, fat: 0.2, carbs: 18 },
  'mango': { cal: 60, protein: 0.8, fat: 0.4, carbs: 15 },
  'pineapple': { cal: 50, protein: 0.5, fat: 0.1, carbs: 13 },
  'watermelon': { cal: 30, protein: 0.6, fat: 0.2, carbs: 7.6 },
  'pear': { cal: 57, protein: 0.4, fat: 0.1, carbs: 15 },
  'peach': { cal: 39, protein: 0.9, fat: 0.3, carbs: 10 },
  'cherry': { cal: 50, protein: 1, fat: 0.3, carbs: 12 },
  'cherries': { cal: 50, protein: 1, fat: 0.3, carbs: 12 },
  'kiwi': { cal: 61, protein: 1.1, fat: 0.5, carbs: 15 },
  'lemon': { cal: 29, protein: 1.1, fat: 0.3, carbs: 9 },
  'lime': { cal: 30, protein: 0.7, fat: 0.2, carbs: 11 },
  'orange juice': { cal: 45, protein: 0.7, fat: 0.2, carbs: 10 },
  'apple juice': { cal: 46, protein: 0.1, fat: 0.1, carbs: 11 },
  'lemon juice': { cal: 22, protein: 0.4, fat: 0.2, carbs: 6.9 },
  'lime juice': { cal: 25, protein: 0.4, fat: 0.1, carbs: 8.4 },
  'lemon zest': { cal: 47, protein: 1.5, fat: 0.3, carbs: 16 },
  'lime zest': { cal: 47, protein: 1.5, fat: 0.3, carbs: 16 },
  'orange zest': { cal: 47, protein: 1.5, fat: 0.3, carbs: 16 },
  
  // Coconut products (per 100g) - macros verified to match calories
  'coconut milk': { cal: 197, protein: 2, fat: 20, carbs: 3 },  // Full fat canned - fixed
  'light coconut milk': { cal: 45, protein: 0.4, fat: 3.6, carbs: 2.8 },  // Fat adjusted for formula
  'coconut water': { cal: 19, protein: 0.7, fat: 0.2, carbs: 3.7 },
  'coconut cream': { cal: 330, protein: 3, fat: 33, carbs: 6 },  // Fixed macros
  'shredded coconut': { cal: 660, protein: 7, fat: 60, carbs: 23 },  // Fat adjusted for formula
  'coconut flakes': { cal: 660, protein: 7, fat: 60, carbs: 23 },
  
  // Legumes (per 100g cooked)
  'beans': { cal: 127, protein: 8.7, fat: 0.5, carbs: 22 },
  'black beans': { cal: 132, protein: 8.9, fat: 0.5, carbs: 24 },
  'chickpeas': { cal: 164, protein: 8.9, fat: 2.6, carbs: 27 },
  'chickpea': { cal: 164, protein: 8.9, fat: 2.6, carbs: 27 },
  'lentils': { cal: 116, protein: 9, fat: 0.4, carbs: 20 },
  'lentil': { cal: 116, protein: 9, fat: 0.4, carbs: 20 },
  'cooked lentils': { cal: 116, protein: 9, fat: 0.4, carbs: 20 },
  'dry lentils': { cal: 353, protein: 25, fat: 1, carbs: 60 },
  'uncooked lentils': { cal: 353, protein: 25, fat: 1, carbs: 60 },
  'raw lentils': { cal: 353, protein: 25, fat: 1, carbs: 60 },
  'cooked beans': { cal: 127, protein: 8.7, fat: 0.5, carbs: 22 },
  'dry beans': { cal: 333, protein: 21, fat: 1.2, carbs: 60 },
  'uncooked beans': { cal: 333, protein: 21, fat: 1.2, carbs: 60 },
  'raw beans': { cal: 333, protein: 21, fat: 1.2, carbs: 60 },
  'cooked black beans': { cal: 132, protein: 8.9, fat: 0.5, carbs: 24 },
  'dry black beans': { cal: 341, protein: 21, fat: 1.4, carbs: 62 },
  'cooked chickpeas': { cal: 164, protein: 8.9, fat: 2.6, carbs: 27 },
  'dry chickpeas': { cal: 364, protein: 19, fat: 6, carbs: 61 },
  
  // Oils & Fats (per 100g)
  'oil': { cal: 884, protein: 0, fat: 100, carbs: 0 },
  'olive oil': { cal: 884, protein: 0, fat: 100, carbs: 0 },
  'vegetable oil': { cal: 884, protein: 0, fat: 100, carbs: 0 },
  'canola oil': { cal: 884, protein: 0, fat: 100, carbs: 0 },
  'sesame oil': { cal: 884, protein: 0, fat: 100, carbs: 0 },
  'coconut oil': { cal: 862, protein: 0, fat: 100, carbs: 0 },
  
  // Nuts & Seeds (per 100g) - fat adjusted to satisfy calories=(P×4)+(C×4)+(F×9)
  'almonds': { cal: 579, protein: 21, fat: 50, carbs: 11 },  // Net carbs after fiber
  'almond': { cal: 579, protein: 21, fat: 50, carbs: 11 },
  'walnuts': { cal: 654, protein: 15, fat: 60, carbs: 14 },
  'walnut': { cal: 654, protein: 15, fat: 60, carbs: 14 },
  'cashews': { cal: 553, protein: 18, fat: 40, carbs: 30 },
  'cashew': { cal: 553, protein: 18, fat: 40, carbs: 30 },
  'peanuts': { cal: 567, protein: 26, fat: 44, carbs: 16 },
  'peanut': { cal: 567, protein: 26, fat: 44, carbs: 16 },
  'pecans': { cal: 691, protein: 9, fat: 67, carbs: 13 },  // Carbs adjusted for formula
  'pecan': { cal: 691, protein: 9, fat: 67, carbs: 13 },
  'pine nuts': { cal: 673, protein: 14, fat: 63, carbs: 13 },
  'pistachios': { cal: 560, protein: 20, fat: 41, carbs: 28 },
  'sunflower seeds': { cal: 584, protein: 21, fat: 47, carbs: 20 },
  'pumpkin seeds': { cal: 559, protein: 30, fat: 44, carbs: 11 },
  'sesame seeds': { cal: 573, protein: 18, fat: 45, carbs: 24 },  // Carbs adjusted for formula
  'chia seeds': { cal: 486, protein: 17, fat: 28, carbs: 42 },
  'flax seeds': { cal: 534, protein: 18, fat: 38, carbs: 30 },  // Carbs adjusted for formula
  
  // Nut Butters (per 100g) - fat adjusted to satisfy calories=(P×4)+(C×4)+(F×9)
  'peanut butter': { cal: 588, protein: 22, fat: 47, carbs: 20 },
  'almond butter': { cal: 614, protein: 21, fat: 50, carbs: 20 },  // Carbs adjusted for formula
  'cashew butter': { cal: 587, protein: 18, fat: 45, carbs: 27 },
  'tahini': { cal: 595, protein: 17, fat: 49, carbs: 21 },
  
  // Condiments & Spreads (per 100g) - high fat items
  'mayonnaise': { cal: 680, protein: 1, fat: 75, carbs: 0.6 },
  'mayo': { cal: 680, protein: 1, fat: 75, carbs: 0.6 },
  
  // Sauces & Condiments (per 100g)
  'tomato passata': { cal: 24, protein: 1.3, fat: 0.1, carbs: 4 },
  'soy sauce': { cal: 53, protein: 8, fat: 0, carbs: 5 },
  'sugar': { cal: 387, protein: 0, fat: 0, carbs: 100 },
  'white sugar': { cal: 387, protein: 0, fat: 0, carbs: 100 },
  'brown sugar': { cal: 380, protein: 0, fat: 0, carbs: 98 },
  'caster sugar': { cal: 387, protein: 0, fat: 0, carbs: 100 },
  'granulated sugar': { cal: 387, protein: 0, fat: 0, carbs: 100 },
  'powdered sugar': { cal: 389, protein: 0, fat: 0, carbs: 100 },
  'icing sugar': { cal: 389, protein: 0, fat: 0, carbs: 100 },
  'honey': { cal: 304, protein: 0.3, fat: 0, carbs: 82 },
  'maple syrup': { cal: 260, protein: 0, fat: 0.1, carbs: 67 },
  'golden syrup': { cal: 310, protein: 0, fat: 0, carbs: 78 },
  'corn syrup': { cal: 286, protein: 0, fat: 0, carbs: 78 },
  'agave': { cal: 310, protein: 0, fat: 0, carbs: 76 },
  'agave nectar': { cal: 310, protein: 0, fat: 0, carbs: 76 },
  'molasses': { cal: 290, protein: 0, fat: 0, carbs: 75 },
  'treacle': { cal: 290, protein: 0, fat: 0, carbs: 75 },
  'date syrup': { cal: 275, protein: 1, fat: 0, carbs: 68 },
  'brown rice syrup': { cal: 307, protein: 0, fat: 0, carbs: 77 },
  'condensed milk': { cal: 321, protein: 8, fat: 9, carbs: 55 },
  'sweetened condensed milk': { cal: 321, protein: 8, fat: 9, carbs: 55 },
  'jam': { cal: 250, protein: 0.4, fat: 0, carbs: 63 },
  'jelly': { cal: 250, protein: 0.4, fat: 0, carbs: 63 },
  'marmalade': { cal: 246, protein: 0.1, fat: 0, carbs: 66 },

  // Spices & Herbs (per 100g - but used in tiny amounts)
  'curry powder': { cal: 325, protein: 14, fat: 14, carbs: 42 },
  'paprika': { cal: 282, protein: 14, fat: 13, carbs: 54 },
  'turmeric': { cal: 354, protein: 8, fat: 10, carbs: 65 },
  'cumin': { cal: 375, protein: 18, fat: 22, carbs: 44 },
  'cinnamon': { cal: 247, protein: 4, fat: 1.2, carbs: 81 },
  'garam masala': { cal: 379, protein: 15, fat: 15, carbs: 45 },
  'pepper': { cal: 251, protein: 10, fat: 3.3, carbs: 64 },
  'salt': { cal: 0, protein: 0, fat: 0, carbs: 0 },
  
  // Fresh herbs (per 100g)
  'cilantro': { cal: 23, protein: 2.1, fat: 0.5, carbs: 3.7 },
  'coriander': { cal: 23, protein: 2.1, fat: 0.5, carbs: 3.7 },  // Fresh leaves
  'fresh coriander': { cal: 23, protein: 2.1, fat: 0.5, carbs: 3.7 },
  'parsley': { cal: 36, protein: 3, fat: 0.8, carbs: 6.3 },
  'fresh parsley': { cal: 36, protein: 3, fat: 0.8, carbs: 6.3 },
  'basil': { cal: 23, protein: 3.2, fat: 0.6, carbs: 2.7 },
  'fresh basil': { cal: 23, protein: 3.2, fat: 0.6, carbs: 2.7 },
  'mint': { cal: 44, protein: 3.3, fat: 0.7, carbs: 8.4 },
  
  // Lime specific entries
  'lime wedge': { cal: 30, protein: 0.7, fat: 0.2, carbs: 11 },
  'lime wedges': { cal: 30, protein: 0.7, fat: 0.2, carbs: 11 },
  'lemon wedge': { cal: 29, protein: 1.1, fat: 0.3, carbs: 9 },
  
  // Additional common ingredients for better coverage
  'broccoli floret': { cal: 35, protein: 2.4, fat: 0.3, carbs: 5.2 },
  'passata': { cal: 24, protein: 1.3, fat: 0.1, carbs: 4 },
  'curry paste': { cal: 120, protein: 2, fat: 8, carbs: 10 },
  'green curry paste': { cal: 120, protein: 2, fat: 8, carbs: 10 },
  'red curry paste': { cal: 120, protein: 2, fat: 8, carbs: 10 },
  
  // Stocks & Broths (per 100ml - very low calorie)
  'chicken stock': { cal: 5, protein: 1, fat: 0.2, carbs: 0.3 },
  'beef stock': { cal: 8, protein: 1.5, fat: 0.2, carbs: 0.3 },
  'vegetable stock': { cal: 4, protein: 0.2, fat: 0, carbs: 0.8 },
  'stock': { cal: 5, protein: 0.8, fat: 0.1, carbs: 0.3 },
  'broth': { cal: 5, protein: 0.8, fat: 0.1, carbs: 0.3 },

  // Prepared & Frozen Foods (per 100g)
  'ice cream': { cal: 207, protein: 3.5, fat: 11, carbs: 24 },
  'vanilla ice cream': { cal: 207, protein: 3.5, fat: 11, carbs: 24 },
  'chocolate ice cream': { cal: 216, protein: 3.8, fat: 11, carbs: 28 },
  'gelato': { cal: 180, protein: 3, fat: 7, carbs: 26 },
  'frozen yogurt': { cal: 127, protein: 3, fat: 4, carbs: 22 },
  'french fries': { cal: 312, protein: 3.4, fat: 15, carbs: 41 },
  'french fry': { cal: 312, protein: 3.4, fat: 15, carbs: 41 },
  'fries': { cal: 312, protein: 3.4, fat: 15, carbs: 41 },
  'fry': { cal: 312, protein: 3.4, fat: 15, carbs: 41 },
  'chips': { cal: 312, protein: 3.4, fat: 15, carbs: 41 },
  'chip': { cal: 312, protein: 3.4, fat: 15, carbs: 41 },
  'hot chips': { cal: 312, protein: 3.4, fat: 15, carbs: 41 },
  'hot chip': { cal: 312, protein: 3.4, fat: 15, carbs: 41 },
  'frozen fries': { cal: 150, protein: 2, fat: 5, carbs: 24 },
  'frozen fry': { cal: 150, protein: 2, fat: 5, carbs: 24 },
  'tater tots': { cal: 160, protein: 2, fat: 8, carbs: 20 },
  'tater tot': { cal: 160, protein: 2, fat: 8, carbs: 20 },

  // Burger & Patties (per 100g)
  'burger patty': { cal: 254, protein: 17, fat: 20, carbs: 0 },
  'beef patty': { cal: 254, protein: 17, fat: 20, carbs: 0 },
  'hamburger patty': { cal: 254, protein: 17, fat: 20, carbs: 0 },
  'patty': { cal: 254, protein: 17, fat: 20, carbs: 0 },
  'patties': { cal: 254, protein: 17, fat: 20, carbs: 0 },
  'veggie patty': { cal: 180, protein: 10, fat: 8, carbs: 16 },
  'plant based patty': { cal: 180, protein: 10, fat: 8, carbs: 16 },

  // Chocolate & Confectionery (per 100g)
  'chocolate': { cal: 535, protein: 8, fat: 30, carbs: 59 },
  'milk chocolate': { cal: 535, protein: 8, fat: 30, carbs: 59 },
  'dark chocolate': { cal: 598, protein: 8, fat: 43, carbs: 46 },
  'white chocolate': { cal: 539, protein: 6, fat: 32, carbs: 59 },
  'chocolate chips': { cal: 479, protein: 5, fat: 25, carbs: 63 },
  'cocoa': { cal: 228, protein: 20, fat: 14, carbs: 58 },
  'cocoa powder': { cal: 228, protein: 20, fat: 14, carbs: 58 },

  // Supplements & Powders (per 100g)
  'protein powder': { cal: 390, protein: 80, fat: 5, carbs: 6 },
  'whey protein': { cal: 390, protein: 80, fat: 5, carbs: 6 },
  'whey': { cal: 390, protein: 80, fat: 5, carbs: 6 },
  'protein shake': { cal: 390, protein: 80, fat: 5, carbs: 6 },
  'casein': { cal: 370, protein: 76, fat: 4, carbs: 8 },

  'water': { cal: 0, protein: 0, fat: 0, carbs: 0 },
  'pasta water': { cal: 2, protein: 0, fat: 0, carbs: 0.5 },
  'ice': { cal: 0, protein: 0, fat: 0, carbs: 0 },
  'ice water': { cal: 0, protein: 0, fat: 0, carbs: 0 },
};

// Expected calorie ranges for common staples (kcal per 100g)
// Used to validate USDA results - reject if outside expected range
const EXPECTED_CALORIE_RANGES = {
  'butter': { min: 650, max: 800, expected: 717 },
  'olive oil': { min: 800, max: 920, expected: 884 },
  'oil': { min: 800, max: 920, expected: 884 },
  'honey': { min: 280, max: 340, expected: 304 },
  'salt': { min: 0, max: 5, expected: 0 },
  'garlic': { min: 100, max: 180, expected: 149 },
  'garlic powder': { min: 300, max: 380, expected: 331 },
  'lemon juice': { min: 15, max: 35, expected: 22 },
  'lemon': { min: 20, max: 40, expected: 29 },
  'salmon': { min: 120, max: 280, expected: 208 },
  'pepper': { min: 200, max: 320, expected: 251 },
  'black pepper': { min: 200, max: 320, expected: 251 },
  'paprika': { min: 250, max: 320, expected: 282 },
  'oregano': { min: 250, max: 320, expected: 265 },
  'sugar': { min: 380, max: 410, expected: 387 },
  'flour': { min: 340, max: 380, expected: 364 },
  'milk': { min: 40, max: 70, expected: 50 },
  'cream': { min: 180, max: 350, expected: 290 },
  'egg': { min: 130, max: 170, expected: 155 },
  'chicken': { min: 100, max: 250, expected: 165 },
  'chicken breast': { min: 100, max: 200, expected: 165 },
  'beef': { min: 180, max: 300, expected: 250 },
  'rice': { min: 100, max: 400, expected: 130 },
  'white rice': { min: 100, max: 400, expected: 130 },
  'pasta': { min: 100, max: 400, expected: 131 },
  'cheese': { min: 80, max: 450, expected: 360 },
  'cottage cheese': { min: 70, max: 130, expected: 98 },
  // CRITICAL: Prevent fruit/veg from matching oil versions
  'avocado': { min: 140, max: 200, expected: 160 },  // Avocado fruit, NOT oil
  'coconut': { min: 280, max: 400, expected: 354 },  // Coconut flesh, NOT oil
  'coconut milk': { min: 40, max: 250, expected: 57 },  // Light ~57, full ~230
  'light coconut milk': { min: 35, max: 65, expected: 45 },  // Light version ~45 kcal
  'quinoa': { min: 100, max: 400, expected: 120 },
  'sweet potato': { min: 80, max: 130, expected: 103 },
  'potato': { min: 70, max: 100, expected: 77 },
  'broccoli': { min: 25, max: 45, expected: 34 },
  'carrot': { min: 35, max: 55, expected: 41 },
  'onion': { min: 30, max: 60, expected: 40 },  // Fresh onion only, reject outliers
  'tomato': { min: 15, max: 40, expected: 18 },  // Passata is ~24
  'tomato passata': { min: 20, max: 40, expected: 24 },
  'ginger': { min: 60, max: 100, expected: 80 },
  'capsicum': { min: 20, max: 45, expected: 31 },
  'red capsicum': { min: 20, max: 45, expected: 31 },
  'bell pepper': { min: 20, max: 45, expected: 31 },
  // Fresh herbs - prevent matching dried spice versions
  'fresh coriander': { min: 15, max: 40, expected: 23 },  // Fresh leaves, NOT seeds
  'cilantro': { min: 15, max: 40, expected: 23 },
  'coriander': { min: 15, max: 50, expected: 23 },  // Fresh leaves only - reject seeds/powder (298 kcal)
  'fresh parsley': { min: 20, max: 50, expected: 36 },
  'fresh basil': { min: 15, max: 40, expected: 23 },
  // Citrus
  'lime': { min: 20, max: 45, expected: 30 },
  'lime wedge': { min: 20, max: 45, expected: 30 },
  // Spices - ground/powder forms
  'curry powder': { min: 280, max: 400, expected: 325 },
  'garam masala': { min: 330, max: 420, expected: 379 },
  'turmeric': { min: 300, max: 400, expected: 354 },
  'cumin': { min: 350, max: 420, expected: 375 },
  // Stocks & Broths - very low calorie, prevent soup matches
  'chicken stock': { min: 2, max: 20, expected: 5 },
  'beef stock': { min: 3, max: 25, expected: 8 },
  'vegetable stock': { min: 2, max: 15, expected: 4 },
  'stock': { min: 2, max: 20, expected: 5 },
  'broth': { min: 2, max: 20, expected: 5 },
  'spinach': { min: 18, max: 30, expected: 23 },
  'baby spinach': { min: 18, max: 30, expected: 23 },
  'parsley': { min: 25, max: 50, expected: 36 },
  'cucumber': { min: 10, max: 20, expected: 15 },
  'celery': { min: 10, max: 20, expected: 14 },
  'lettuce': { min: 10, max: 20, expected: 15 },
  'cabbage': { min: 20, max: 35, expected: 25 },
  'green beans': { min: 25, max: 40, expected: 31 },
  'eggplant': { min: 20, max: 35, expected: 25 },
  'zucchini': { min: 12, max: 25, expected: 17 },
  'mushroom': { min: 18, max: 30, expected: 22 },
  'asparagus': { min: 16, max: 28, expected: 20 },
  'corn': { min: 75, max: 100, expected: 86 },
  'peas': { min: 70, max: 95, expected: 81 },
};

// Validate if USDA result makes sense for the ingredient
function validateUsdaResult(ingredient, usdaData) {
  if (!usdaData || !usdaData.kcal_per_100g) return false;
  
  const ingredientLower = ingredient.toLowerCase();
  const returnedCalories = usdaData.kcal_per_100g;
  const matchedDesc = (usdaData.matched_description || '').toLowerCase();
  
  // Check against expected ranges for known staples
  for (const [staple, range] of Object.entries(EXPECTED_CALORIE_RANGES)) {
    if (ingredientLower.includes(staple)) {
      if (returnedCalories < range.min || returnedCalories > range.max) {
        console.warn(`  ✗ USDA validation failed for "${ingredient}": ${returnedCalories} kcal/100g outside expected ${range.min}-${range.max}`);
        return false;
      }
      break;
    }
  }
  
  // Check if matched description contains any key words from ingredient
  const ingredientWords = ingredientLower.split(/\s+/).filter(w => w.length > 3);
  const hasRelevantWord = ingredientWords.some(word => matchedDesc.includes(word));
  
  // Be more lenient - if calories are in range and we have any match, accept
  if (!hasRelevantWord && ingredientWords.length > 0) {
    // Check if at least the core ingredient is mentioned
    const coreIngredients = ['butter', 'oil', 'honey', 'salt', 'garlic', 'lemon', 'salmon', 
                            'pepper', 'paprika', 'oregano', 'chicken', 'beef', 'pork', 'fish'];
    const hasCoreMatch = coreIngredients.some(core => 
      ingredientLower.includes(core) && matchedDesc.includes(core)
    );
    
    if (!hasCoreMatch) {
      console.warn(`  ✗ USDA validation failed for "${ingredient}": "${matchedDesc}" seems unrelated`);
      return false;
    }
  }
  
  return true;
}

async function fetchUsdaNutritionPer100g(foodName) {
  if (!foodName || !foodName.trim()) {
    return null;
  }
  
  const cacheKey = foodName.toLowerCase().trim();
  if (usdaNutritionCache[cacheKey]) {
    return usdaNutritionCache[cacheKey];
  }
  
  try {
    const response = await fetch(`/api/nutrition/search?q=${encodeURIComponent(foodName)}`);
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      if (errorData.fallback) {
        return { fallback: true, error: errorData.error };
      }
      return null;
    }
    
    const data = await response.json();
    
    // Validate the USDA result before caching
    if (!validateUsdaResult(foodName, data)) {
      return { fallback: true, error: 'Failed validation' };
    }
    
    usdaNutritionCache[cacheKey] = data;
    return data;
  } catch (error) {
    console.warn(`USDA lookup failed for "${foodName}":`, error.message);
    return { fallback: true, error: error.message };
  }
}

function getConfidenceLevel(unit, usdaSuccess) {
  const explicitUnits = ['g', 'gram', 'grams', 'kg', 'ml', 'l', 'oz', 'lb', 'tsp', 'tbsp', 'cup', 'cups'];
  const normalizedUnit = (unit || '').toLowerCase().trim();
  
  if (!usdaSuccess) {
    return 'low';
  }
  
  if (explicitUnits.includes(normalizedUnit)) {
    return 'high';
  }
  
  if (['piece', 'pieces', 'handful', 'pinch', 'dash', 'slice', 'slices'].includes(normalizedUnit) || !normalizedUnit) {
    return 'medium';
  }
  
  return 'medium';
}

// Helper to check if ingredient is a herb/garnish
function isHerbOrGarnish(normalizedIngredient) {
  return HERB_GARNISH_KEYWORDS.some(herb => normalizedIngredient.includes(herb));
}

// Helper to check if ingredient is a seasoning (when no unit specified)
function isSeasoning(normalizedIngredient) {
  return SEASONING_KEYWORDS.some(spice => normalizedIngredient.includes(spice));
}

function normalizeIngredientForNutrition(name, preserveLean = false) {
  if (!name || typeof name !== 'string') return '';
  
  let normalized = name.toLowerCase().trim();
  normalized = normalized.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  
  // Descriptors to remove - note: 'lean' is conditionally preserved for protein matching
  const descriptors = ['fresh', 'organic', 'frozen', 'chopped', 'diced', 'minced', 'sliced', 'grated', 'shredded', 'crushed', 'whole', 'large', 'medium', 'small', 'extra', 'boneless', 'skinless', 'unsalted', 'salted', 'packed', 'loosely', 'firmly', 'finely', 'roughly', 'thinly'];
  
  // Only add 'lean' to removal list if we're not preserving it
  if (!preserveLean) {
    descriptors.push('lean');
  }
  
  descriptors.forEach(desc => {
    normalized = normalized.replace(new RegExp('\\b' + desc + '\\b', 'g'), '');
  });
  normalized = normalized.replace(/\s+/g, ' ').trim();
  
  if (normalized.endsWith('ies') && normalized.length > 4) {
    normalized = normalized.slice(0, -3) + 'y';
  } else if ((normalized.endsWith('oes') || normalized.endsWith('shes') || normalized.endsWith('ches') || normalized.endsWith('sses') || normalized.endsWith('xes') || normalized.endsWith('zes')) && normalized.length > 4) {
    normalized = normalized.slice(0, -2);
  } else if (normalized.endsWith('s') && normalized.length > 2 && !normalized.endsWith('ss')) {
    normalized = normalized.slice(0, -1);
  }
  
  return normalized;
}

// Helper to find the best PIECE_WEIGHTS match (prefers longer/more specific matches)
function findBestPieceWeight(normalizedIngredient) {
  let bestMatch = null;
  let bestWeight = null;
  let bestMatchLength = 0;
  
  // Sort keys by length descending to prefer more specific matches
  const sortedKeys = Object.keys(PIECE_WEIGHTS).sort((a, b) => b.length - a.length);
  
  for (const key of sortedKeys) {
    // Check if ingredient contains the key
    if (normalizedIngredient.includes(key)) {
      if (key.length > bestMatchLength) {
        bestMatch = key;
        bestWeight = PIECE_WEIGHTS[key];
        bestMatchLength = key.length;
      }
    }
  }
  
  // If no match found, check if any key contains the ingredient (for short ingredient names)
  if (!bestMatch && normalizedIngredient.length > 3) {
    for (const key of sortedKeys) {
      if (key.includes(normalizedIngredient) && key.length > bestMatchLength) {
        bestMatch = key;
        bestWeight = PIECE_WEIGHTS[key];
        bestMatchLength = key.length;
      }
    }
  }
  
  return { match: bestMatch, weight: bestWeight };
}

// Handful amounts (for leafy veg vs dense items)
const HANDFUL_WEIGHTS = {
  // Leafy vegetables - light and bulky
  'cabbage': 35, 'red cabbage': 35, 'green cabbage': 35, 'napa cabbage': 35,
  'lettuce': 25, 'spinach': 25, 'kale': 25, 'arugula': 20,
  'mixed greens': 25, 'salad': 30,
  // Denser items
  'nuts': 30, 'almonds': 30, 'walnuts': 30, 'cashews': 30, 'peanuts': 30,
  'seeds': 15, 'sesame seeds': 8, 'sunflower seeds': 15, 'pumpkin seeds': 15,
  'cheese': 25, 'shredded cheese': 25, 'grated cheese': 15,
  'herbs': 10, 'cilantro': 10, 'parsley': 10, 'basil': 8,
  'berries': 40, 'blueberries': 40, 'raspberries': 35,
  'default': 30
};

// Count-based units that indicate pieces/items
const COUNT_BASED_UNITS = [
  'piece', 'pieces', 'whole', 'large', 'medium', 'small', 'handful', 'handfuls',
  'pinch', 'pinches', 'dash', 'dashes',  // Tiny amounts for seasonings
  'clove', 'cloves', 'stalk', 'stalks', 'slice', 'slices', 'strip', 'strips',
  // Protein cuts
  'fillet', 'fillets', 'breast', 'breasts', 'thigh', 'thighs',
  'drumstick', 'drumsticks', 'wing', 'wings', 'leg', 'legs',
  'steak', 'steaks', 'chop', 'chops', 'cutlet', 'cutlets',
  'loin', 'loins', 'rib', 'ribs', 'rack', 'racks',
  'patty', 'patties', 'medallion', 'medallions',
  // Seafood
  'shrimp', 'prawn', 'prawns', 'scallop', 'scallops',
  'oyster', 'oysters', 'clam', 'clams', 'mussel', 'mussels',
  'tail', 'tails',
  // Baked goods
  'bagel', 'bagels', 'muffin', 'muffins', 'roll', 'rolls',
  'tortilla', 'tortillas', 'pita', 'pitas', 'naan',
  'pancake', 'pancakes', 'waffle', 'waffles', 'crepe', 'crepes',
  // Other
  'link', 'links', 'rasher', 'rashers', 'sausage', 'sausages',
  'scoop', 'scoops'
];

function convertToGrams(quantity, unit, ingredientName) {
  if (!quantity || isNaN(quantity)) quantity = 1;
  
  const normalizedUnit = (unit || '').toLowerCase().trim();
  const normalizedIngredient = normalizeIngredientForNutrition(ingredientName);
  
  // Direct weight units (only when explicitly grams - empty unit goes to piece weight lookup)
  if (normalizedUnit === 'g' || normalizedUnit === 'gram' || normalizedUnit === 'grams') {
    return quantity;
  }
  
  if (normalizedUnit === 'kg' || normalizedUnit === 'kilogram' || normalizedUnit === 'kilograms') {
    return quantity * 1000;
  }
  if (normalizedUnit === 'oz' || normalizedUnit === 'ounce' || normalizedUnit === 'ounces') {
    return quantity * 28.35;
  }
  if (normalizedUnit === 'lb' || normalizedUnit === 'lbs' || normalizedUnit === 'pound' || normalizedUnit === 'pounds') {
    return quantity * 453.6;
  }
  
  // Count-based units (pieces, fillets, breasts, etc.)
  if (COUNT_BASED_UNITS.includes(normalizedUnit) || normalizedUnit === '' || !normalizedUnit) {
    // Special handling for "pinch" - very small amount (~0.3g)
    if (normalizedUnit === 'pinch' || normalizedUnit === 'pinches') {
      return quantity * PINCH_WEIGHT;
    }
    
    // Special handling for "dash" - small amount (~0.6g)
    if (normalizedUnit === 'dash' || normalizedUnit === 'dashes') {
      return quantity * DASH_WEIGHT;
    }
    
    // Special handling for "handful" - use HANDFUL_WEIGHTS
    if (normalizedUnit === 'handful' || normalizedUnit === 'handfuls') {
      // Try to find specific handful weight for this ingredient
      for (const [key, handfulWeight] of Object.entries(HANDFUL_WEIGHTS)) {
        if (key !== 'default' && normalizedIngredient.includes(key)) {
          return quantity * handfulWeight;
        }
      }
      // Use default handful weight
      return quantity * HANDFUL_WEIGHTS.default;
    }
    
    // Check herbs/garnishes first (3-5g default)
    if (isHerbOrGarnish(normalizedIngredient)) {
      return quantity * HERB_DEFAULT_WEIGHT;
    }
    
    // Check seasonings (3g ~ 1 tsp default)
    if (isSeasoning(normalizedIngredient)) {
      return quantity * SEASONING_DEFAULT_WEIGHT;
    }
    
    const { match, weight } = findBestPieceWeight(normalizedIngredient);
    
    if (weight) {
      return quantity * weight;
    }
    
    // Check if the unit itself gives us a hint (e.g., "fillet" as unit)
    if (PIECE_WEIGHTS[normalizedUnit]) {
      return quantity * PIECE_WEIGHTS[normalizedUnit];
    }
    
    // Fallback: use generic piece weight (100g)
    return quantity * 100;
  }
  
  // Volume units - convert to grams using ingredient-specific table first, then density fallback
  const volumeUnits = ['cup', 'cups', 'tbsp', 'tablespoon', 'tablespoons', 'tsp', 'teaspoon', 'teaspoons', 
                       'ml', 'milliliter', 'milliliters', 'l', 'liter', 'litre', 'litres',
                       'fl oz', 'fluid ounce', 'fluid ounces', 'pint', 'quart', 'gallon',
                       'scoop', 'scoops'];
  
  if (volumeUnits.includes(normalizedUnit)) {
    const unitKey = normalizedUnit.replace(/s$/, '').replace('tablespoon', 'tbsp').replace('teaspoon', 'tsp');
    const unitLookup = unitKey === 'cup' ? 'cup' : unitKey === 'tbsp' ? 'tbsp' : unitKey === 'tsp' ? 'tsp' : unitKey === 'scoop' ? 'scoop' : null;
    
    // PRIORITY 1: Direct ingredient-specific gram weight from INGREDIENT_UNIT_GRAMS
    if (unitLookup) {
      for (const key of INGREDIENT_UNIT_GRAMS_SORTED_KEYS) {
        if (normalizedIngredient === key || normalizedIngredient.includes(key) || key.includes(normalizedIngredient)) {
          const unitWeights = INGREDIENT_UNIT_GRAMS[key];
          if (unitWeights[unitLookup]) {
            return quantity * unitWeights[unitLookup];
          }
        }
      }
    }
    
    // PRIORITY 2: ml-based conversion with ingredient-specific density
    const mlAmount = UNIT_CONVERSIONS[normalizedUnit] || 1;
    const totalMl = quantity * mlAmount;
    
    let density = INGREDIENT_DENSITIES['default_solid'];
    const liquidKeywords = ['milk', 'cream', 'water', 'juice', 'broth', 'stock', 'wine', 'oil', 'vinegar', 'sauce', 'honey', 'syrup', 'beer'];
    const isLiquid = liquidKeywords.some(liquid => normalizedIngredient.includes(liquid));
    if (isLiquid) {
      density = INGREDIENT_DENSITIES['default_liquid'];
    }
    
    for (const [key, d] of Object.entries(INGREDIENT_DENSITIES)) {
      if (key !== 'default_solid' && key !== 'default_liquid' && normalizedIngredient.includes(key)) {
        density = d;
        break;
      }
    }
    
    return totalMl * density;
  }
  
  if (UNIT_CONVERSIONS[normalizedUnit]) {
    return quantity * UNIT_CONVERSIONS[normalizedUnit];
  }
  
  return quantity * 100; // Safer default
}

// Enhanced version that returns weight info for transparency
function convertToGramsWithInfo(quantity, unit, ingredientName) {
  if (!quantity || isNaN(quantity)) quantity = 1;
  
  const normalizedUnit = (unit || '').toLowerCase().trim();
  const normalizedIngredient = normalizeIngredientForNutrition(ingredientName);
  
  let grams = 0;
  let assumedWeightPerUnit = null;
  let matchedKey = null;
  let isEstimate = false;
  
  // Direct weight units (only when explicitly grams - empty unit goes to piece weight lookup)
  if (normalizedUnit === 'g' || normalizedUnit === 'gram' || normalizedUnit === 'grams') {
    return { grams: quantity, assumedWeightPerUnit: null, matchedKey: null, isEstimate: false };
  }
  
  if (normalizedUnit === 'kg' || normalizedUnit === 'kilogram' || normalizedUnit === 'kilograms') {
    return { grams: quantity * 1000, assumedWeightPerUnit: null, matchedKey: null, isEstimate: false };
  }
  if (normalizedUnit === 'oz' || normalizedUnit === 'ounce' || normalizedUnit === 'ounces') {
    return { grams: quantity * 28.35, assumedWeightPerUnit: null, matchedKey: null, isEstimate: false };
  }
  if (normalizedUnit === 'lb' || normalizedUnit === 'lbs' || normalizedUnit === 'pound' || normalizedUnit === 'pounds') {
    return { grams: quantity * 453.6, assumedWeightPerUnit: null, matchedKey: null, isEstimate: false };
  }
  
  // Count-based units
  if (COUNT_BASED_UNITS.includes(normalizedUnit) || normalizedUnit === '' || !normalizedUnit) {
    // SPECIAL: Handle "pinch" - very small amount (~0.3g)
    if (normalizedUnit === 'pinch' || normalizedUnit === 'pinches') {
      return { 
        grams: quantity * PINCH_WEIGHT, 
        assumedWeightPerUnit: PINCH_WEIGHT, 
        matchedKey: 'pinch', 
        isEstimate: true 
      };
    }
    
    // SPECIAL: Handle "dash" - small amount (~0.6g)
    if (normalizedUnit === 'dash' || normalizedUnit === 'dashes') {
      return { 
        grams: quantity * DASH_WEIGHT, 
        assumedWeightPerUnit: DASH_WEIGHT, 
        matchedKey: 'dash', 
        isEstimate: true 
      };
    }
    
    // SPECIAL: Handle "handful" with ingredient-specific weights
    if (normalizedUnit === 'handful' || normalizedUnit === 'handfuls') {
      for (const [key, handfulWeight] of Object.entries(HANDFUL_WEIGHTS)) {
        if (key !== 'default' && normalizedIngredient.includes(key)) {
          return { 
            grams: quantity * handfulWeight, 
            assumedWeightPerUnit: handfulWeight, 
            matchedKey: key + ' handful', 
            isEstimate: true 
          };
        }
      }
      return { 
        grams: quantity * HANDFUL_WEIGHTS.default, 
        assumedWeightPerUnit: HANDFUL_WEIGHTS.default, 
        matchedKey: 'handful', 
        isEstimate: true 
      };
    }
    
    // PRIORITY 1: Check if it's a herb/garnish (use small default: 5g)
    if (isHerbOrGarnish(normalizedIngredient)) {
      return { 
        grams: quantity * HERB_DEFAULT_WEIGHT, 
        assumedWeightPerUnit: HERB_DEFAULT_WEIGHT, 
        matchedKey: 'herb/garnish', 
        isEstimate: true 
      };
    }
    
    // PRIORITY 2: Check if it's a seasoning without explicit unit (use 3g ~ 1 tsp)
    if (isSeasoning(normalizedIngredient)) {
      return { 
        grams: quantity * SEASONING_DEFAULT_WEIGHT, 
        assumedWeightPerUnit: SEASONING_DEFAULT_WEIGHT, 
        matchedKey: 'seasoning', 
        isEstimate: true 
      };
    }
    
    // PRIORITY 3: Look up specific piece weights
    const { match, weight } = findBestPieceWeight(normalizedIngredient);
    
    if (weight) {
      return { 
        grams: quantity * weight, 
        assumedWeightPerUnit: weight, 
        matchedKey: match, 
        isEstimate: true 
      };
    }
    
    if (PIECE_WEIGHTS[normalizedUnit]) {
      return { 
        grams: quantity * PIECE_WEIGHTS[normalizedUnit], 
        assumedWeightPerUnit: PIECE_WEIGHTS[normalizedUnit], 
        matchedKey: normalizedUnit, 
        isEstimate: true 
      };
    }
    
    // Fallback - low confidence: no specific piece weight found
    return { grams: quantity * 100, assumedWeightPerUnit: 100, matchedKey: 'default', isEstimate: true, lowConfidence: true };
  }
  
  // Volume units - convert to grams using ingredient-specific table first, then density fallback
  const volumeUnits = ['cup', 'cups', 'tbsp', 'tablespoon', 'tablespoons', 'tsp', 'teaspoon', 'teaspoons', 
                       'ml', 'milliliter', 'milliliters', 'l', 'liter', 'litre', 'litres',
                       'fl oz', 'fluid ounce', 'fluid ounces', 'pint', 'quart', 'gallon',
                       'scoop', 'scoops'];
  
  if (volumeUnits.includes(normalizedUnit)) {
    const unitKey = normalizedUnit.replace(/s$/, '').replace('tablespoon', 'tbsp').replace('teaspoon', 'tsp');
    const unitLookup = unitKey === 'cup' ? 'cup' : unitKey === 'tbsp' ? 'tbsp' : unitKey === 'tsp' ? 'tsp' : unitKey === 'scoop' ? 'scoop' : null;
    
    if (unitLookup) {
      for (const key of INGREDIENT_UNIT_GRAMS_SORTED_KEYS) {
        if (normalizedIngredient === key || normalizedIngredient.includes(key) || key.includes(normalizedIngredient)) {
          const unitWeights = INGREDIENT_UNIT_GRAMS[key];
          if (unitWeights[unitLookup]) {
            const gramsPerUnit = unitWeights[unitLookup];
            return { 
              grams: quantity * gramsPerUnit, 
              assumedWeightPerUnit: gramsPerUnit, 
              matchedKey: key + ' (' + unitLookup + ')', 
              isEstimate: false 
            };
          }
        }
      }
    }
  }
  
  // Fallback: density-based volume conversion (no specific table match)
  grams = convertToGrams(quantity, unit, ingredientName);
  return { grams, assumedWeightPerUnit: null, matchedKey: null, isEstimate: true, lowConfidence: true };
}

function getNutritionCacheKey(recipe) {
  if (!recipe) return '';
  
  const ingredientStr = (recipe.ingredients || []).map(ing => {
    if (typeof ing === 'string') return ing;
    return `${ing.quantity || ''}-${ing.unit || ''}-${ing.name || ''}`;
  }).join('|');
  
  const servings = recipe.defaultServings || recipe.servings || 2;
  return `${ingredientStr}::${servings}`;
}

function loadCachedNutrition() {
  if (!currentRecipe) return false;
  
  const cache = currentRecipe.nutritionCache;
  if (!cache) return false;
  
  const currentKey = getNutritionCacheKey(currentRecipe);
  if (cache.key !== currentKey) return false;
  
  updateNutritionDisplay();
  
  const unmatchedEl = document.getElementById('nutrition-unmatched');
  const calculateBtn = document.getElementById('calculate-nutrition-btn');
  
  
  if (unmatchedEl && cache.unmatchedIngredients && cache.unmatchedIngredients.length > 0) {
    unmatchedEl.textContent = `Some ingredients couldn't be calculated: ${cache.unmatchedIngredients.join(', ')}`;
    unmatchedEl.style.display = 'block';
  } else if (unmatchedEl) {
    unmatchedEl.style.display = 'none';
  }
  
  if (calculateBtn) {
    calculateBtn.textContent = 'Recalculate';
  }
  
  if (cache.breakdownItems) {
    const servings = currentRecipe.defaultServings || currentRecipe.servings || 2;
    renderNutritionBreakdown(cache.breakdownItems, servings);
  }
  
  if (cache.calculatedAt) {
    const ago = getTimeAgo(cache.calculatedAt);
    const disclaimer = document.querySelector('.nutrition-disclaimer');
    if (disclaimer) {
      disclaimer.textContent = `Last calculated ${ago}. Nutrition values are estimates and may vary depending on ingredient brands, preparation methods, and data sources.`;
    }
  }
  
  return true;
}

function getTimeAgo(timestamp) {
  const diff = Date.now() - timestamp;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

let nutritionDisplayMode = 'serving'; // 'serving' or 'whole'

function setNutritionMode(mode) {
  nutritionDisplayMode = mode;
  
  const perServingBtn = document.getElementById('nutrition-mode-per-serving');
  const wholeBtn = document.getElementById('nutrition-mode-whole');
  if (perServingBtn) perServingBtn.classList.toggle('active', mode === 'serving');
  if (wholeBtn) wholeBtn.classList.toggle('active', mode === 'whole');
  
  updateNutritionDisplay();
}

function updateNutritionDisplay() {
  if (!currentRecipe || !currentRecipe.nutritionCache) return;
  const cache = currentRecipe.nutritionCache;
  const servings = cache.servings || currentRecipe.defaultServings || currentRecipe.servings || 2;
  
  const isWhole = nutritionDisplayMode === 'whole';
  const totalCals = cache.totalCalories !== undefined ? cache.totalCalories : (cache.caloriesPerServing || 0) * servings;
  const totalProtein = cache.totalProtein !== undefined ? cache.totalProtein : (cache.proteinPerServing || 0) * servings;
  const totalFat = cache.totalFat !== undefined ? cache.totalFat : (cache.fatPerServing || 0) * servings;
  const totalCarbs = cache.totalCarbs !== undefined ? cache.totalCarbs : (cache.carbsPerServing || 0) * servings;
  
  const cals = isWhole ? totalCals : totalCals / servings;
  const protein = isWhole ? totalProtein : totalProtein / servings;
  const fat = isWhole ? totalFat : totalFat / servings;
  const carbs = isWhole ? totalCarbs : totalCarbs / servings;
  
  const caloriesEl = document.getElementById('nutrition-calories-value');
  const labelEl = document.getElementById('nutrition-calories-label');
  const macrosEl = document.getElementById('nutrition-macros');
  
  if (caloriesEl) {
    caloriesEl.textContent = `${Math.round(cals || 0)} kcal`;
  }
  if (labelEl) {
    labelEl.textContent = isWhole ? 'Calories for whole recipe' : `Calories per serving (${servings} servings)`;
  }
  if (macrosEl) {
    if (protein > 0 || fat > 0 || carbs > 0) {
      macrosEl.innerHTML = `
        <div class="macro-block"><span class="macro-label">Protein</span><span class="macro-value">${protein.toFixed(1)}g</span></div>
        <div class="macro-block"><span class="macro-label">Fat</span><span class="macro-value">${fat.toFixed(1)}g</span></div>
        <div class="macro-block"><span class="macro-label">Carbs</span><span class="macro-value">${carbs.toFixed(1)}g</span></div>
      `;
      macrosEl.style.display = 'flex';
    } else {
      macrosEl.innerHTML = '';
      macrosEl.style.display = 'none';
    }
  }
  
  if (cache.breakdownItems) {
    renderNutritionBreakdown(cache.breakdownItems, servings);
  }
}

const NUTRITION_MERGE_ALIASES = {
  'baby spinach': 'spinach',
  'english spinach': 'spinach',
  'spring onion': 'green onion',
  'scallion': 'green onion',
  'capsicum': 'bell pepper',
  'white rice': 'rice'
};

const MERGE_STRIP_DESCRIPTORS = [
  'raw', 'fresh', 'dried', 'dry', 'cooked', 'uncooked', 'frozen', 'thawed',
  'minced', 'chopped', 'diced', 'sliced', 'grated', 'shredded', 'crushed',
  'julienned', 'cubed', 'halved', 'quartered', 'torn', 'pulled', 'flaked',
  'melted', 'softened', 'toasted', 'roasted', 'grilled', 'smoked', 'fried',
  'sauteed', 'steamed', 'blanched', 'boiled', 'poached', 'braised', 'seared',
  'peeled', 'deseeded', 'seeded', 'cored', 'pitted', 'trimmed', 'deveined',
  'extra-virgin', 'extra virgin', 'virgin', 'pure', 'refined',
  'unsalted', 'salted', 'skinless', 'boneless', 'bone-in', 'skin-on',
  'free-range', 'free range', 'organic', 'grass-fed', 'grass fed',
  'freshly', 'finely', 'roughly', 'thinly', 'thickly', 'coarsely',
  'loosely', 'firmly', 'lightly', 'well',
  'packed', 'heaped', 'heaping', 'level', 'rounded',
  'small', 'medium', 'large', 'extra large', 'jumbo', 'baby', 'mini', 'tiny',
  'ripe', 'firm', 'tender', 'lean', 'thick', 'thin',
  'whole', 'cracked', 'flaky', 'flaked',
  'optional', 'about'
];

const MERGE_STRIP_PHRASES = [
  'at room temperature', 'to serve', 'for garnish', 'for garnishing',
  'for topping', 'for serving', 'for decoration', 'for drizzling',
  'to taste', 'as needed', 'if desired', 'if needed',
  'divided', 'plus more', 'or more', 'or less', 'or to taste',
  'cut into', 'torn into', 'broken into'
];

const MERGE_IRREGULAR_PLURALS = {
  'breasts': 'breast', 'thighs': 'thigh', 'drumsticks': 'drumstick',
  'wings': 'wing', 'legs': 'leg', 'fillets': 'fillet', 'steaks': 'steak',
  'chops': 'chop', 'ribs': 'rib', 'cutlets': 'cutlet', 'tenderloins': 'tenderloin',
  'cloves': 'clove', 'pieces': 'piece', 'leaves': 'leaf',
  'stalks': 'stalk', 'sprigs': 'sprig', 'strips': 'strip', 'slices': 'slice',
  'wedges': 'wedge', 'halves': 'half', 'quarters': 'quarter',
  'bunches': 'bunch', 'handfuls': 'handful',
  'potatoes': 'potato', 'tomatoes': 'tomato', 'avocados': 'avocado',
  'mangoes': 'mango', 'berries': 'berry', 'cherries': 'cherry',
  'strawberries': 'strawberry', 'blueberries': 'blueberry', 'raspberries': 'raspberry',
  'anchovies': 'anchovy', 'sardines': 'sardine',
  'onions': 'onion', 'carrots': 'carrot', 'peppers': 'pepper',
  'mushrooms': 'mushroom', 'zucchinis': 'zucchini', 'cucumbers': 'cucumber',
  'radishes': 'radish', 'squashes': 'squash',
  'eggs': 'egg', 'shallots': 'shallot', 'leeks': 'leek',
  'noodles': 'noodle', 'tortillas': 'tortilla',
  'florets': 'floret', 'heads': 'head', 'ears': 'ear',
  'prawns': 'prawn', 'shrimps': 'shrimp', 'scallops': 'scallop', 'mussels': 'mussel'
};

function buildCanonicalIngredientKey(name) {
  if (!name || typeof name !== 'string') return '';

  let key = name.toLowerCase().trim();

  key = key.replace(/[(),.:;!?'"]/g, ' ').replace(/\s+/g, ' ').trim();

  for (const phrase of MERGE_STRIP_PHRASES) {
    const idx = key.indexOf(phrase);
    if (idx >= 0) {
      key = (key.substring(0, idx) + ' ' + key.substring(idx + phrase.length)).trim();
    }
  }

  const sortedDescriptors = [...MERGE_STRIP_DESCRIPTORS].sort((a, b) => b.length - a.length);
  for (const desc of sortedDescriptors) {
    const regex = new RegExp('\\b' + desc.replace(/-/g, '[-\\s]?') + '\\b', 'gi');
    key = key.replace(regex, ' ');
  }
  key = key.replace(/\s+/g, ' ').trim();

  key = applySubtypeFamilyCollapsing(key);

  const words = key.split(' ');
  const singularized = words.map(w => {
    if (MERGE_IRREGULAR_PLURALS[w]) return MERGE_IRREGULAR_PLURALS[w];
    if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
    if ((w.endsWith('shes') || w.endsWith('ches') || w.endsWith('sses') || w.endsWith('xes') || w.endsWith('zes')) && w.length > 4) return w.slice(0, -2);
    if (w.endsWith('s') && w.length > 3 && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
    return w;
  });
  key = singularized.join(' ');

  for (const [alias, canonical] of Object.entries(NUTRITION_MERGE_ALIASES)) {
    const aliasWords = alias.split(' ');
    const keyWords = key.split(' ');
    if (aliasWords.length === 1) {
      if (keyWords.includes(alias)) {
        key = key.replace(new RegExp('\\b' + alias + '\\b', 'g'), canonical);
      }
    } else {
      if (key.includes(alias)) {
        key = key.replace(alias, canonical);
      }
    }
  }

  key = key.replace(/\s+/g, ' ').trim();

  if (key.length < 2) return name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

  return key;
}

async function calculateNutrition() {
  try {
    if (!currentRecipe || !currentRecipe.ingredients) {
      console.error('No recipe or ingredients found');
      return;
    }
    
    const ingredients = currentRecipe.ingredients;
    // Clear old cached nutrition to force fresh calculation
    // This ensures any fixes to calculation logic take effect immediately
    delete currentRecipe.nutritionCache;
    const servings = currentRecipe.defaultServings || currentRecipe.servings || 2;
    
    // Show loading state
    const caloriesEl = document.getElementById('nutrition-calories-value');
    const calculateBtn = document.getElementById('calculate-nutrition-btn');
    if (caloriesEl) caloriesEl.textContent = 'Loading...';
    if (calculateBtn) {
      calculateBtn.textContent = 'Fetching USDA data...';
      calculateBtn.disabled = true;
    }
    
    // === HEADER ===
    console.log('%c═══════════════════════════════════════════════════════════════', 'color: #F7941D; font-weight: bold; font-size: 14px;');
    console.log('%c🍎 NUTRITION CALCULATION DEBUG BREAKDOWN (USDA Enhanced)', 'color: #F7941D; font-weight: bold; font-size: 14px;');
    console.log('%c═══════════════════════════════════════════════════════════════', 'color: #F7941D; font-weight: bold; font-size: 14px;');
    console.log(`Recipe: ${currentRecipe.title}`);
    console.log(`Total Servings: ${servings}`);
    console.log(`Total Ingredients: ${ingredients.length}`);
    console.log('');
    
    // === RAW INGREDIENT LIST ===
    console.log('%c📋 RAW INGREDIENT LIST:', 'color: #2D2D2D; font-weight: bold; font-size: 12px;');
    const rawIngredients = [];
    for (let i = 0; i < ingredients.length; i++) {
      const ingredient = ingredients[i];
      let name, quantity, unit;
      
      if (typeof ingredient === 'string') {
        const parsed = parseIngredientString(ingredient);
        name = parsed.name;
        quantity = (parsed.isFallback && isPantryNoPieceItem(parsed.name)) ? null : parsed.quantity;
        unit = parsed.unit;
      } else {
        name = ingredient.name || '';
        quantity = ingredient.quantity !== null && ingredient.quantity !== undefined ? ingredient.quantity : (isPantryNoPieceItem(ingredient.name || '') ? null : 1);
        unit = ingredient.unit || '';
      }
      
      if (!unit || unit === '') {
        let weightMatch = name.match(/[\s(]*(\d+(?:\.\d+)?)\s*(g|gram|grams|kg|kilogram|kilograms|oz|ounce|ounces)\s*\)?$/i);
        if (!weightMatch) {
          weightMatch = name.match(/^(\d+(?:\.\d+)?)\s*(g|gram|grams|kg|kilogram|kilograms|oz|ounce|ounces)\s+(.+)/i);
          if (weightMatch) {
            const embeddedWeight = parseFloat(weightMatch[1]);
            unit = weightMatch[2].toLowerCase();
            name = weightMatch[3].trim();
            quantity = embeddedWeight * quantity;
            console.log(`  ⚖️ Extracted prefix weight: "${ingredient.name || ingredient}" → "${name}" ${quantity}${unit}`);
          }
        } else {
          const embeddedWeight = parseFloat(weightMatch[1]);
          unit = weightMatch[2].toLowerCase();
          name = name.replace(/[\s(]*\d+(?:\.\d+)?\s*(?:g|gram|grams|kg|kilogram|kilograms|oz|ounce|ounces)\s*\)?$/i, '').trim();
          quantity = embeddedWeight * quantity;
          console.log(`  ⚖️ Extracted suffix weight: "${ingredient.name || ingredient}" → "${name}" ${quantity}${unit}`);
        }
      }
      
      rawIngredients.push({ name, quantity, unit, index: i + 1 });
      console.log(`  ${i + 1}. "${name}" | Qty: ${quantity} ${unit}`);
    }
    console.log('');
    
    // === INGREDIENT DEDUPLICATION / MERGING ===
    console.log('%c🔄 INGREDIENT DEDUPLICATION:', 'color: #2D2D2D; font-weight: bold; font-size: 12px;');
    const ingredientGroups = new Map();

    for (const ingredient of rawIngredients) {
      const canonicalKey = buildCanonicalIngredientKey(ingredient.name);
      console.log(`  🔑 "${ingredient.name}" → key: "${canonicalKey}"`);

      const gramsInfo = convertToGramsWithInfo(ingredient.quantity, ingredient.unit, ingredient.name);

      if (!ingredientGroups.has(canonicalKey)) {
        ingredientGroups.set(canonicalKey, {
          displayName: ingredient.name,
          entries: [],
          totalGrams: 0
        });
      }

      const group = ingredientGroups.get(canonicalKey);
      group.entries.push({
        originalName: ingredient.name,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
        grams: gramsInfo.grams,
        gramsInfo: gramsInfo,
        index: ingredient.index
      });
      group.totalGrams += gramsInfo.grams;
    }

    const mergedIngredients = [];
    for (const [canonicalKey, group] of ingredientGroups) {
      const merged = group.entries.length > 1;
      if (merged) {
        const sourceNames = group.entries.map(e => `"${e.originalName}" (${e.grams.toFixed(0)}g)`).join(' + ');
        console.log(`  🔗 MERGED: ${sourceNames} → "${canonicalKey}" = ${group.totalGrams.toFixed(0)}g total`);
      }
      mergedIngredients.push({
        name: group.displayName,
        quantity: group.totalGrams,
        unit: 'g',
        index: group.entries[0].index,
        merged: merged,
        mergedFrom: merged ? group.entries.map(e => e.originalName) : null,
        mergedGrams: group.totalGrams,
        gramsInfo: group.entries[0].gramsInfo,
        lowConfidence: group.entries.some(e => e.gramsInfo.lowConfidence)
      });
    }

    if (mergedIngredients.length < rawIngredients.length) {
      console.log(`  📉 Reduced from ${rawIngredients.length} to ${mergedIngredients.length} unique ingredients`);
    } else {
      console.log('  ✅ No duplicates found');
    }
    console.log('');

    // === DETAILED CALCULATION TABLE ===
    console.log('%c📊 DETAILED INGREDIENT CALCULATIONS:', 'color: #2D2D2D; font-weight: weight: bold; font-size: 12px;');
    console.log('%c┌─────┬──────────────────────┬───────────────────┬──────────┬──────────┬─────────────┬──────────────┬──────────┐', 'color: #999;');
    console.log('%c│ # │ Ingredient │ Matched As │ Cal/g │ Grams │ Multiplier │ Calories │ Fat(g) │', 'color: #999; font-weight: bold;');
    console.log('%c├─────┼──────────────────────┼───────────────────┼──────────┼──────────┼─────────────┼──────────────┼──────────┤', 'color: #999;');
    
    let totalCalories = 0;
    let totalProtein = 0;
    let totalFat = 0;
    let totalCarbs = 0;
    const unmatchedIngredients = [];
    const assumedWeights = [];
    const calculationRows = [];
    const breakdownItems = [];
    let usdaSuccessCount = 0;
    let localFallbackCount = 0;
    
    // Fat tracking for sanity checks
    const fatSources = []; // Track where fat comes from
    const EXPLICIT_FAT_KEYWORDS = ['oil', 'butter', 'ghee', 'lard', 'dripping', 'margarine', 'shortening', 'fat'];
    const HIGH_FAT_FOODS = ['avocado', 'cheese', 'cream', 'coconut', 'nut', 'seed', 'bacon', 'sausage'];
    
    // Oil/fat weight guardrails (per tbsp)
    const OIL_TBSP_GRAMS = 13.5; // Standard: 13-14g per tbsp for oils
    const OIL_TSP_GRAMS = 4.5;   // Standard: 4-5g per tsp
    
    for (const ingredient of mergedIngredients) {
      const { name, quantity, unit } = ingredient;
      
      // Check if original name contains "lean" - if so, try matching with lean preserved first
      const hasLean = name.toLowerCase().includes('lean');
      const normalizedWithLean = hasLean ? normalizeIngredientForNutrition(name, true) : null;
      const normalizedName = normalizeIngredientForNutrition(name, false);
      
      let caloriesPerGram = null;
      let matchedKey = null;
      let source = 'local';
      let proteinPer100g = null;
      let fatPer100g = null;
      let carbPer100g = null;
      
      // === PRIORITY 1: Try local MACRO_DATABASE first (curated per-100g values) ===
      // Local data is curated from verified USDA raw food values and takes priority
      // over live USDA API which can return branded, cooked, or variant products
      const nameLower = normalizedName.toLowerCase();
      const originalNameLower = name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
      let macroKey = null;
      
      let modifierOverrideName = null;
      const nameLowerForModifiers = originalNameLower;
      
      if (/\bpasta\s+water\b/.test(nameLowerForModifiers)) {
        modifierOverrideName = 'pasta water';
      } else if (/\bwater\b/.test(nameLowerForModifiers) && !/\bcoconut\s+water\b/.test(nameLowerForModifiers)) {
        const waterIngredients = ['pasta water', 'ice water', 'water'];
        for (const wi of waterIngredients) {
          if (nameLowerForModifiers.includes(wi) && MACRO_DATABASE[wi]) {
            modifierOverrideName = wi;
            break;
          }
        }
        if (!modifierOverrideName && MACRO_DATABASE['water']) {
          modifierOverrideName = 'water';
        }
      }
      
      if (/\bzest\b/.test(nameLowerForModifiers)) {
        if (nameLowerForModifiers.includes('lemon') && MACRO_DATABASE['lemon zest']) modifierOverrideName = 'lemon zest';
        else if (nameLowerForModifiers.includes('lime') && MACRO_DATABASE['lime zest']) modifierOverrideName = 'lime zest';
        else if (nameLowerForModifiers.includes('orange') && MACRO_DATABASE['orange zest']) modifierOverrideName = 'orange zest';
      }
      
      if (/\bjuice\b/.test(nameLowerForModifiers) && !nameLowerForModifiers.includes('orange juice') && !nameLowerForModifiers.includes('apple juice')) {
        if (nameLowerForModifiers.includes('lemon') && MACRO_DATABASE['lemon juice']) modifierOverrideName = 'lemon juice';
        else if (nameLowerForModifiers.includes('lime') && MACRO_DATABASE['lime juice']) modifierOverrideName = 'lime juice';
      }
      
      if (modifierOverrideName) {
        macroKey = modifierOverrideName;
      }
      
      if (!macroKey) {
        const isDryKeyword = /\b(dry|dried|uncooked|raw)\b/i.test(originalNameLower);
        let dryPrefixedName = null;
        if (isDryKeyword) {
          const baseName = originalNameLower.replace(/\b(dry|dried|uncooked|raw)\b/g, '').replace(/\s+/g, ' ').trim();
          dryPrefixedName = 'dry ' + baseName;
          if (MACRO_DATABASE[dryPrefixedName]) {
            macroKey = dryPrefixedName;
          } else {
            const uncookedName = 'uncooked ' + baseName;
            if (MACRO_DATABASE[uncookedName]) {
              macroKey = uncookedName;
            } else {
              const rawName = 'raw ' + baseName;
              if (MACRO_DATABASE[rawName]) {
                macroKey = rawName;
              }
            }
          }
        }
      }
      
      if (!macroKey && MACRO_DATABASE[nameLower]) {
        macroKey = nameLower;
      }
      if (!macroKey) {
        if (MACRO_DATABASE[originalNameLower]) {
          macroKey = originalNameLower;
        }
      }
      if (!macroKey) {
        const macroKeys = Object.keys(MACRO_DATABASE).sort((a, b) => b.length - a.length);
        for (const mk of macroKeys) {
          if (nameLower.includes(mk) && mk.length > 2) {
            macroKey = mk;
            break;
          }
        }
      }
      if (!macroKey) {
        const macroKeys = Object.keys(MACRO_DATABASE).sort((a, b) => b.length - a.length);
        for (const mk of macroKeys) {
          if (originalNameLower.includes(mk) && mk.length > 2) {
            macroKey = mk;
            break;
          }
        }
      }
      if (!macroKey && nameLower.length > 3) {
        for (const mk of Object.keys(MACRO_DATABASE)) {
          if (mk.includes(nameLower) && mk.match(new RegExp(`\\b${nameLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`))) {
            macroKey = mk;
            break;
          }
        }
      }
      if (!macroKey) {
        const words = nameLower.split(' ');
        for (const word of words) {
          if (word.length > 2 && MACRO_DATABASE[word]) {
            macroKey = word;
            break;
          }
        }
      }
      
      if (macroKey) {
        const macros = MACRO_DATABASE[macroKey];
        caloriesPerGram = macros.cal / 100;
        matchedKey = macroKey;
        proteinPer100g = macros.protein;
        fatPer100g = macros.fat;
        carbPer100g = macros.carbs;
        source = 'local';
        localFallbackCount++;
        console.log(`  ✓ Local match for "${name}": ${macroKey} (${macros.cal} kcal/100g)`);
      }
      
      // === PRIORITY 2: Try USDA FoodData Central for ingredients NOT in local database ===
      if (caloriesPerGram === null) {
        try {
          const usdaData = await fetchUsdaNutritionPer100g(normalizedName);
          if (usdaData && usdaData.kcal_per_100g && !usdaData.fallback) {
            caloriesPerGram = usdaData.kcal_per_100g / 100;
            matchedKey = usdaData.matched_description || normalizedName;
            source = 'USDA';
            proteinPer100g = usdaData.protein_g_per_100g;
            fatPer100g = usdaData.fat_g_per_100g;
            carbPer100g = usdaData.carb_g_per_100g;
            usdaSuccessCount++;
            console.log(`  ✓ USDA match for "${name}": ${usdaData.matched_description} (${usdaData.kcal_per_100g} kcal/100g)`);
          }
        } catch (e) {
          console.warn(`  USDA lookup failed for "${name}":`, e.message);
        }
      }
      
      // === PRIORITY 3: CALORIE_DATABASE fallback (calories only) ===
      if (caloriesPerGram === null) {
        if (caloriesPerGram === null) {
          // 0. If "lean" was in original, try exact match with lean preserved first
          if (hasLean && normalizedWithLean && CALORIE_DATABASE[normalizedWithLean]) {
            caloriesPerGram = CALORIE_DATABASE[normalizedWithLean];
            matchedKey = normalizedWithLean;
          }
          
          // 0b. Try contains match with lean preserved
          if (caloriesPerGram === null && hasLean && normalizedWithLean) {
            const sortedKeys = Object.keys(CALORIE_DATABASE).sort((a, b) => b.length - a.length);
            for (const key of sortedKeys) {
              if (key.includes('lean') && normalizedWithLean.includes(key.replace('lean ', '').trim()) && key.length > 2) {
                caloriesPerGram = CALORIE_DATABASE[key];
                matchedKey = key;
                break;
              }
            }
          }
          
          // 1. Exact match on full normalized name
          if (caloriesPerGram === null && CALORIE_DATABASE[normalizedName]) {
            caloriesPerGram = CALORIE_DATABASE[normalizedName];
            matchedKey = normalizedName;
          }
          
          // 2. Check if ingredient CONTAINS any database key (longer keys first)
          if (caloriesPerGram === null) {
            const sortedKeys = Object.keys(CALORIE_DATABASE).sort((a, b) => b.length - a.length);
            for (const key of sortedKeys) {
              if (normalizedName.includes(key) && key.length > 2) {
                caloriesPerGram = CALORIE_DATABASE[key];
                matchedKey = key;
                break;
              }
            }
          }
          
          // 3. Word-by-word fallback
          if (caloriesPerGram === null) {
            const words = normalizedName.split(' ');
            for (const word of words) {
              if (word.length > 2 && CALORIE_DATABASE[word]) {
                caloriesPerGram = CALORIE_DATABASE[word];
                matchedKey = word;
                break;
              }
            }
          }
          
          // 4. Reverse check - if database key contains the ingredient name
          if (caloriesPerGram === null && normalizedName.length > 4) {
            for (const [key, cals] of Object.entries(CALORIE_DATABASE)) {
              if (key.includes(normalizedName)) {
                caloriesPerGram = cals;
                matchedKey = key;
                break;
              }
            }
          }
          
          if (caloriesPerGram !== null) {
            source = 'local (cal only)';
            localFallbackCount++;
            const calPer100 = caloriesPerGram * 100;
            if (calPer100 >= 800) {
              proteinPer100g = 0;
              fatPer100g = calPer100 / 9;
              carbPer100g = 0;
            } else if (calPer100 >= 200) {
              proteinPer100g = calPer100 * 0.15 / 4;
              fatPer100g = calPer100 * 0.30 / 9;
              carbPer100g = calPer100 * 0.55 / 4;
            } else {
              proteinPer100g = calPer100 * 0.20 / 4;
              fatPer100g = calPer100 * 0.05 / 9;
              carbPer100g = calPer100 * 0.75 / 4;
            }
          }
        }
      }
      
      if (caloriesPerGram !== null) {
        const weightInfo = convertToGramsWithInfo(quantity, unit, name);
        if (ingredient.merged) {
          weightInfo.lowConfidence = ingredient.lowConfidence;
        }
        const grams = weightInfo.grams;
        const ingredientCals = grams * caloriesPerGram;
        totalCalories += ingredientCals;
        
        // Track macros from USDA or local MACRO_DATABASE (or estimated from calorie-only data)
        let ingredientFat = 0;
        if (grams > 0) {
          if (proteinPer100g) totalProtein += grams * proteinPer100g / 100;
          if (fatPer100g) {
            ingredientFat = grams * fatPer100g / 100;
            totalFat += ingredientFat;
            
            // Track fat source for debugging
            const isExplicitFat = EXPLICIT_FAT_KEYWORDS.some(kw => name.toLowerCase().includes(kw));
            const isHighFatFood = HIGH_FAT_FOODS.some(kw => name.toLowerCase().includes(kw));
            fatSources.push({
              ingredient: name,
              fatGrams: ingredientFat,
              type: isExplicitFat ? 'explicit' : (isHighFatFood ? 'inherent' : 'trace'),
              source: source === 'USDA' ? 'USDA' : 'local'
            });
          }
          if (carbPer100g) totalCarbs += grams * carbPer100g / 100;
        }
        
        // SANITY CHECK: Flag if herb/spice/seasoning/garnish contributes >50 kcal (likely unit error)
        const normalizedForCheck = normalizeIngredientForNutrition(name);
        const isSuspicious = (isHerbOrGarnish(normalizedForCheck) || isSeasoning(normalizedForCheck)) && ingredientCals > 50;
        if (isSuspicious) {
          console.warn(`⚠️ SANITY CHECK FAILED: "${name}" (herb/spice/garnish) shows ${ingredientCals.toFixed(0)} kcal - likely a unit error! Expected <50 kcal.`);
        }
        
        let multiplierNote = '';
        if (weightInfo.isEstimate && weightInfo.assumedWeightPerUnit) {
          multiplierNote = `${quantity}×${weightInfo.assumedWeightPerUnit}g`;
          assumedWeights.push({
            name: name,
            count: quantity,
            assumedWeight: weightInfo.assumedWeightPerUnit,
            matchedAs: weightInfo.matchedKey,
            totalGrams: grams
          });
        } else if (unit) {
          multiplierNote = `${quantity}${unit}`;
        } else {
          multiplierNote = `${quantity}`;
        }
        
        const sourceTag = source === 'USDA' ? '🌐' : '📦';
        const fatDisplay = ingredientFat > 0 ? ingredientFat.toFixed(1) : '—';
        calculationRows.push({
          name: name.substring(0, 20),
          matchedAs: matchedKey,
          caloriesPerGram: caloriesPerGram.toFixed(2),
          grams: grams.toFixed(1),
          multiplier: multiplierNote,
          calories: ingredientCals.toFixed(0),
          fat: ingredientFat,
          flagged: isSuspicious,
          source: source
        });
        
        const ingredientProtein = grams > 0 && proteinPer100g ? grams * proteinPer100g / 100 : 0;
        const ingredientCarbs = grams > 0 && carbPer100g ? grams * carbPer100g / 100 : 0;
        breakdownItems.push({
          name: name,
          quantity: quantity,
          unit: unit,
          grams: grams,
          calories: ingredientCals,
          protein: ingredientProtein,
          carbs: ingredientCarbs,
          fat: ingredientFat,
          source: source,
          matched: true,
          matchedAs: matchedKey,
          isEstimate: weightInfo.isEstimate,
          assumedWeightPerUnit: weightInfo.assumedWeightPerUnit,
          lowConfidence: weightInfo.lowConfidence || false,
          merged: ingredient.merged || false,
          mergedFrom: ingredient.mergedFrom || null
        });
        
        console.log(`│ ${ingredient.index} │ ${name.padEnd(20, ' ')} │ ${matchedKey.substring(0,17).padEnd(17, ' ')} │ ${caloriesPerGram.toFixed(2).padStart(8, ' ')} │ ${grams.toFixed(1).padStart(8, ' ')} │ ${multiplierNote.padStart(11, ' ')} │ ${ingredientCals.toFixed(0).padStart(12, ' ')} │ ${fatDisplay.padStart(8, ' ')} │ ${sourceTag}${isSuspicious ? ' ⚠️' : ''}`);
      } else {
        if (name && name.trim()) {
          unmatchedIngredients.push(name.trim());
          breakdownItems.push({
            name: name.trim(),
            quantity: quantity,
            unit: unit,
            grams: 0,
            calories: 0,
            protein: 0,
            carbs: 0,
            fat: 0,
            source: 'none',
            matched: false
          });
          console.log(`│ ${ingredient.index} │ ${name.padEnd(20, ' ')} │ ${'NOT FOUND'.padEnd(17, ' ')} │ ${'—'.padStart(8, ' ')} │ ${'—'.padStart(8, ' ')} │ ${'—'.padStart(11, ' ')} │ ${'0'.padStart(12, ' ')} │ ${'—'.padStart(8, ' ')} │`);
        }
      }
    }
    
    console.log('%c└─────┴──────────────────────┴───────────────────┴──────────┴──────────┴─────────────┴──────────────┴──────────┘', 'color: #999;');
    console.log('');
    
    // === ASSUMPTIONS ===
    if (assumedWeights.length > 0) {
      console.log('%c⚠️  ASSUMPTIONS MADE:', 'color: #F7941D; font-weight: bold; font-size: 12px;');
      for (const assumed of assumedWeights) {
        console.log(`  • ${assumed.name}: Assumed ${assumed.count} ${assumed.matchedAs} @ ~${assumed.assumedWeight}g each = ${assumed.totalGrams.toFixed(0)}g total`);
      }
      console.log('');
    }
    
    // === DATA SOURCE SUMMARY ===
    console.log('%c📡 DATA SOURCES:', 'color: #2D2D2D; font-weight: bold; font-size: 12px;');
    console.log(`  🌐 USDA FoodData Central: ${usdaSuccessCount} ingredients`);
    console.log(`  📦 Local database (fallback): ${localFallbackCount} ingredients`);
    console.log('');
    
    // === FAT BREAKDOWN (Debug Transparency) ===
    if (fatSources.length > 0) {
      console.log('%c🧈 FAT SOURCE BREAKDOWN:', 'color: #2D2D2D; font-weight: bold; font-size: 12px;');
      const explicitFat = fatSources.filter(f => f.type === 'explicit');
      const inherentFat = fatSources.filter(f => f.type === 'inherent');
      const traceFat = fatSources.filter(f => f.type === 'trace');
      
      if (explicitFat.length > 0) {
        console.log('  Explicit fat sources (oil/butter/etc):');
        for (const f of explicitFat) {
          console.log(`    • ${f.ingredient}: ${f.fatGrams.toFixed(1)}g fat`);
        }
      }
      if (inherentFat.length > 0) {
        console.log('  Inherent fat (cheese/avocado/nuts/etc):');
        for (const f of inherentFat) {
          console.log(`    • ${f.ingredient}: ${f.fatGrams.toFixed(1)}g fat`);
        }
      }
      if (traceFat.length > 0) {
        console.log('  Trace fat (from other ingredients):');
        for (const f of traceFat) {
          console.log(`    • ${f.ingredient}: ${f.fatGrams.toFixed(1)}g fat`);
        }
      }
      console.log(`  TOTAL FAT: ${totalFat.toFixed(1)}g`);
      console.log('');
    }
    
    // === FAT SANITY CHECK ===
    const fatCalories = totalFat * 9;
    const fatPercentage = totalCalories > 0 ? (fatCalories / totalCalories) * 100 : 0;
    
    // Check if fat seems inflated (>60% of calories from fat and not explicitly high-fat dish)
    const isHighFatRecipe = currentRecipe.title && 
      ['fried', 'deep fried', 'coconut', 'cream', 'butter', 'cheese', 'keto', 'bacon']
        .some(kw => currentRecipe.title.toLowerCase().includes(kw));
    
    if (fatPercentage > 60 && !isHighFatRecipe && totalFat > 20) {
      console.warn('%c⚠️ FAT SANITY CHECK WARNING:', 'color: #ff6600; font-weight: bold;');
      console.warn(`  Fat provides ${fatPercentage.toFixed(1)}% of total calories (${fatCalories.toFixed(0)} of ${totalCalories.toFixed(0)} kcal)`);
      console.warn(`  This may indicate fat double-counting. Review fat sources above.`);
      console.log('');
    }
    
    // === FINAL CALCULATION ===
    // USE INGREDIENT-SUMMED CALORIES as source of truth
    // Each ingredient's calories = (grams / 100) × kcal_per_100g from USDA/local database
    // Do NOT re-derive from macros — Atwater factors (P×4, C×4, F×9) are approximations
    // that don't match actual USDA kcal values for many foods (fiber, water content, etc.)
    const proteinPerServing = totalProtein / servings;
    const fatPerServing = totalFat / servings;
    const carbsPerServing = totalCarbs / servings;
    const caloriesPerServing = totalCalories / servings;
    
    console.log('%c📈 FINAL CALCULATION:', 'color: #2D2D2D; font-weight: bold; font-size: 12px;');
    console.log(`  Total (whole recipe): Cals=${totalCalories.toFixed(0)} | P=${totalProtein.toFixed(1)}g | C=${totalCarbs.toFixed(1)}g | F=${totalFat.toFixed(1)}g`);
    console.log(`  ÷ Number of Servings: ${servings}`);
    console.log('%c  = Calories Per Serving: ' + Math.round(caloriesPerServing) + ' kcal', 'color: #F7941D; font-weight: bold; font-size: 12px;');
    console.log(`  Protein: ${proteinPerServing.toFixed(1)}g | Fat: ${fatPerServing.toFixed(1)}g | Carbs: ${carbsPerServing.toFixed(1)}g (per serving)`);
    console.log('');
    
    // === UNMATCHED INGREDIENTS ===
    if (unmatchedIngredients.length > 0) {
      console.log('%c⚠️  UNMATCHED INGREDIENTS (not in database):', 'color: #F7941D; font-weight: bold; font-size: 12px;');
      for (const unmatched of unmatchedIngredients) {
        console.log(`  • ${unmatched}`);
      }
      console.log('');
    }
    
    console.log('%c═══════════════════════════════════════════════════════════════', 'color: #F7941D; font-weight: bold; font-size: 14px;');
    
    currentRecipe.nutritionCache = {
      key: getNutritionCacheKey(currentRecipe),
      caloriesPerServing: caloriesPerServing,
      proteinPerServing: proteinPerServing,
      fatPerServing: fatPerServing,
      carbsPerServing: carbsPerServing,
      totalCalories: totalCalories,
      totalProtein: totalProtein,
      totalFat: totalFat,
      totalCarbs: totalCarbs,
      servings: servings,
      unmatchedIngredients: unmatchedIngredients,
      assumedWeights: assumedWeights,
      usdaCount: usdaSuccessCount,
      localCount: localFallbackCount,
      breakdownItems: breakdownItems,
      calculatedAt: Date.now()
    };
    
    saveRecipes();
    
    updateNutritionDisplay();
    
    const unmatchedEl = document.getElementById('nutrition-unmatched');
    
    if (unmatchedEl) {
      if (unmatchedIngredients.length > 0) {
        unmatchedEl.textContent = `Some ingredients couldn't be calculated: ${unmatchedIngredients.join(', ')}`;
        unmatchedEl.style.display = 'block';
      } else {
        unmatchedEl.style.display = 'none';
      }
    }
    
    if (calculateBtn) {
      calculateBtn.textContent = '✓ Updated';
      calculateBtn.disabled = false;
      calculateBtn.blur();
      calculateBtn.style.transition = 'none';
      calculateBtn.style.background = '#4CAF50';
      calculateBtn.style.borderColor = '#4CAF50';
      calculateBtn.style.color = '#fff';
      setTimeout(() => {
        calculateBtn.style.transition = 'background 0.4s, border-color 0.4s, color 0.4s';
        calculateBtn.style.background = '';
        calculateBtn.style.borderColor = '';
        calculateBtn.style.color = '';
        calculateBtn.textContent = 'Recalculate';
      }, 1200);
    }
    
    renderNutritionBreakdown(breakdownItems, servings);
    
  } catch (error) {
    console.error('Error calculating nutrition:', error);
    const calculateBtn = document.getElementById('calculate-nutrition-btn');
    if (calculateBtn) {
      calculateBtn.textContent = 'Recalculate';
      calculateBtn.disabled = false;
    }
  }
}

function renderNutritionBreakdown(breakdownItems, servings) {
  let container = document.getElementById('nutrition-breakdown-container');
  if (!container) {
    const nutritionResult = document.getElementById('nutrition-result');
    if (!nutritionResult) return;
    container = document.createElement('div');
    container.id = 'nutrition-breakdown-container';
    container.style.cssText = 'background:none;border:none;box-shadow:none;border-radius:0;';
    nutritionResult.parentNode.insertBefore(container, nutritionResult.nextSibling);
  }

  const formatNum = (n) => {
    if (n === 0) return '0';
    if (n < 1) return n.toFixed(1);
    return Math.round(n).toString();
  };

  const formatGrams = (g) => {
    if (g === 0) return '0g';
    if (g < 1) return g.toFixed(1) + 'g';
    return Math.round(g) + 'g';
  };

  const formatQty = (qty, unit) => {
    if (!qty && !unit) return '';
    let qtyStr = '';
    if (qty) {
      if (qty % 1 === 0) qtyStr = qty.toString();
      else qtyStr = qty.toFixed(1);
    }
    if (unit) return `${qtyStr} ${unit}`.trim();
    if (qtyStr) return qtyStr;
    return '';
  };

  let itemsHtml = '';
  let totalCals = 0, totalP = 0, totalC = 0, totalF = 0;
  let totalGrams = 0;

  const isWhole = nutritionDisplayMode === 'whole';
  
  for (const item of breakdownItems) {
    const divisor = isWhole ? 1 : servings;
    const displayValues = {
      calories: item.calories / divisor,
      protein: item.protein / divisor,
      carbs: item.carbs / divisor,
      fat: item.fat / divisor
    };
    totalCals += displayValues.calories;
    totalP += displayValues.protein;
    totalC += displayValues.carbs;
    totalF += displayValues.fat;
    totalGrams += item.grams;

    const qtyDisplay = formatQty(item.quantity, item.unit);
    const gramsDisplay = formatGrams(item.grams);
    const unitIsGrams = item.unit && ['g', 'gram', 'grams', 'kg', 'oz', 'lb', 'lbs'].includes(item.unit.toLowerCase());
    const gramsNote = qtyDisplay && !unitIsGrams ? `${qtyDisplay} = ${gramsDisplay}` : gramsDisplay;

    if (!item.matched) {
      itemsHtml += `
        <div class="breakdown-item breakdown-item-unmatched">
          <div class="breakdown-item-name">${item.name} <span class="breakdown-grams">(${qtyDisplay || '?'})</span></div>
          <div class="breakdown-item-values breakdown-not-found">nutrition not found / using 0</div>
        </div>`;
    } else {
      const lowConfClass = item.lowConfidence ? ' breakdown-item-low-confidence' : '';
      const lowConfNote = item.lowConfidence ? ' <span class="breakdown-low-conf">estimate</span>' : '';
      const mergeNote = item.merged ? ' <span class="breakdown-merged">merged</span>' : '';
      itemsHtml += `
        <div class="breakdown-item${lowConfClass}">
          <div class="breakdown-item-name">${item.name} <span class="breakdown-grams">(${gramsNote})</span>${lowConfNote}${mergeNote}</div>
          <div class="breakdown-item-values">Cals ${formatNum(displayValues.calories)} | P ${formatNum(displayValues.protein)}g | C ${formatNum(displayValues.carbs)}g | F ${formatNum(displayValues.fat)}g</div>
        </div>`;
    }
  }

  itemsHtml += `
    <div class="breakdown-item breakdown-total">
      <div class="breakdown-item-name">${isWhole ? 'TOTAL whole recipe' : 'TOTAL per serving'}</div>
      <div class="breakdown-item-values">Cals ${formatNum(totalCals)} | P ${formatNum(totalP)}g | C ${formatNum(totalC)}g | F ${formatNum(totalF)}g</div>
    </div>`;

  container.innerHTML = `
    <button class="breakdown-toggle" onclick="this.parentElement.classList.toggle('expanded')">
      See nutrition breakdown
      <span class="breakdown-toggle-arrow">&#9662;</span>
    </button>
    <div class="breakdown-content">
      ${itemsHtml}
    </div>`;

  container.classList.remove('expanded');
}

function parseIngredientString(str) {
  if (!str || typeof str !== 'string') {
    return { quantity: 1, unit: '', name: str || '' };
  }
  
  const unicodeFracs = { '½': 0.5, '⅓': 0.33, '⅔': 0.67, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
  const fracChars = Object.keys(unicodeFracs).join('');
  let text = str.trim();

  const UNITS_PATTERN = 'cups?|tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|kilograms?|ml|milliliters?|l|liters?|litres?|cloves?|stalks?|slices?|cans?|bunche?s?|heads?|sprigs?|fillets?|breasts?|thighs?|pieces?|whole|pinch|dash|handful|jars?|packets?|bags?|bottles?|packs?';
  const STRICT_UNITS = 'cups?|tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|kilograms?|ml|milliliters?|l|liters?|litres?|cloves?|stalks?|slices?|cans?|bunche?s?|heads?|sprigs?|fillets?|breasts?|thighs?|pieces?|whole|pinch|dash|handful|jars?|packets?|bottles?';

  function parseFractionText(s) {
    let t = s.trim();
    let m = t.match(new RegExp(`^(\\d+)\\s*([${fracChars}])$`));
    if (m) return parseInt(m[1], 10) + (unicodeFracs[m[2]] || 0);
    m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
    if (m) return parseInt(m[1], 10) + parseInt(m[2], 10) / parseInt(m[3], 10);
    m = t.match(new RegExp(`^([${fracChars}])$`));
    if (m) return unicodeFracs[m[1]] || 0;
    m = t.match(/^(\d+)\/(\d+)$/);
    if (m) return parseInt(m[1], 10) / parseInt(m[2], 10);
    const n = parseFloat(t);
    return isNaN(n) ? null : n;
  }

  const leadingParens = text.match(new RegExp(`^\\(\\s*([\\d./½⅓⅔¼¾⅛⅜⅝⅞ ]+)\\s*(${STRICT_UNITS})\\s*\\)\\s+(.+)$`, 'i'));
  if (leadingParens) {
    const qty = parseFractionText(leadingParens[1]);
    if (qty !== null) {
      return {
        quantity: qty,
        unit: leadingParens[2].toLowerCase().trim(),
        name: leadingParens[3].trim()
      };
    }
  }

  const leadingParensSize = text.match(/^\(\s*([\d./½⅓⅔¼¾⅛⅜⅝⅞ ]+)\s*(large|medium|small)\s*\)\s+(.+)$/i);
  if (leadingParensSize) {
    const qty = parseFractionText(leadingParensSize[1]);
    if (qty !== null) {
      return {
        quantity: qty,
        unit: '',
        name: leadingParensSize[3].trim()
      };
    }
  }

  const trailingParens = text.match(new RegExp(`^(.+?)\\s*\\(\\s*([\\d./½⅓⅔¼¾⅛⅜⅝⅞ ]+)\\s*(${STRICT_UNITS})\\s*\\)\\s*$`, 'i'));
  if (trailingParens) {
    const qty = parseFractionText(trailingParens[2]);
    if (qty !== null) {
      return {
        quantity: qty,
        unit: trailingParens[3].toLowerCase().trim(),
        name: trailingParens[1].trim()
      };
    }
  }

  const trailingParensExtra = text.match(new RegExp(`^(.+?)\\s*\\(\\s*([\\d./½⅓⅔¼¾⅛⅜⅝⅞ ]+)\\s*(${STRICT_UNITS})\\b[^)]*\\)\\s*$`, 'i'));
  if (trailingParensExtra) {
    const qty = parseFractionText(trailingParensExtra[2]);
    if (qty !== null) {
      return {
        quantity: qty,
        unit: trailingParensExtra[3].toLowerCase().trim(),
        name: trailingParensExtra[1].trim()
      };
    }
  }

  const trailingParensQtyOnly = text.match(/^(.+?)\s*\(\s*([\d./½⅓⅔¼¾⅛⅜⅝⅞ ]+)\s*\)\s*$/);
  if (trailingParensQtyOnly) {
    const qty = parseFractionText(trailingParensQtyOnly[2]);
    if (qty !== null && qty > 0) {
      return {
        quantity: qty,
        unit: '',
        name: trailingParensQtyOnly[1].trim()
      };
    }
  }

  const trailingSpaceUnit = text.match(new RegExp(`^(.+?)\\s+(\\d+(?:\\.\\d+)?)\\s*(${STRICT_UNITS})\\s*$`, 'i'));
  if (trailingSpaceUnit) {
    const candidateName = trailingSpaceUnit[1].trim();
    if (candidateName && !/^\d+$/.test(candidateName)) {
      return {
        quantity: parseFloat(trailingSpaceUnit[2]) || 1,
        unit: trailingSpaceUnit[3].toLowerCase().trim(),
        name: candidateName
      };
    }
  }

  const trailingAttached = text.match(new RegExp(`^(.+?)\\s+(\\d+(?:\\.\\d+)?)(${STRICT_UNITS})\\s*$`, 'i'));
  if (trailingAttached) {
    const candidateName = trailingAttached[1].trim();
    if (candidateName && !/^\d+$/.test(candidateName)) {
      return {
        quantity: parseFloat(trailingAttached[2]) || 1,
        unit: trailingAttached[3].toLowerCase().trim(),
        name: candidateName
      };
    }
  }

  const trailingFractionUnit = text.match(new RegExp(`^(.+?)\\s+([\\d./½⅓⅔¼¾⅛⅜⅝⅞]+(?:\\s+\\d+/\\d+)?)\\s+(${STRICT_UNITS})\\s*$`, 'i'));
  if (trailingFractionUnit) {
    const candidateName = trailingFractionUnit[1].trim();
    const qty = parseFractionText(trailingFractionUnit[2]);
    if (candidateName && qty !== null && !/^\d+$/.test(candidateName)) {
      return {
        quantity: qty,
        unit: trailingFractionUnit[3].toLowerCase().trim(),
        name: candidateName
      };
    }
  }

  const trailingNumberOnly = text.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s+(large|medium|small|whole)\s*$/i);
  if (trailingNumberOnly) {
    const candidateName = trailingNumberOnly[1].trim();
    if (candidateName && !/^\d+$/.test(candidateName)) {
      return {
        quantity: parseFloat(trailingNumberOnly[2]) || 1,
        unit: '',
        name: candidateName
      };
    }
  }

  const attachedLeading = text.match(new RegExp(`^(\\d+(?:\\.\\d+)?)(${UNITS_PATTERN})\\b\\s+(.+)$`, 'i'));
  if (attachedLeading) {
    return {
      quantity: parseFloat(attachedLeading[1]) || 1,
      unit: attachedLeading[2].toLowerCase().trim(),
      name: attachedLeading[3].trim()
    };
  }
  
  let mixedMatch = text.match(new RegExp(`^(\\d+)\\s*([${fracChars}])(.*)$`));
  if (mixedMatch) {
    const whole = parseInt(mixedMatch[1], 10);
    const fracVal = unicodeFracs[mixedMatch[2]] || 0;
    text = (whole + fracVal) + mixedMatch[3];
  }
  let mixedAscii = text.match(/^(\d+)\s+(\d+)\/(\d+)(.*)$/);
  if (mixedAscii) {
    const whole = parseInt(mixedAscii[1], 10);
    const num = parseInt(mixedAscii[2], 10);
    const denom = parseInt(mixedAscii[3], 10);
    text = (whole + num / denom) + mixedAscii[4];
  }
  let standaloneUnicode = text.match(new RegExp(`^([${fracChars}])(.*)$`));
  if (standaloneUnicode) {
    text = (unicodeFracs[standaloneUnicode[1]] || 0) + standaloneUnicode[2];
  }
  let standaloneAscii = text.match(/^(\d+)\/(\d+)(.*)$/);
  if (standaloneAscii) {
    text = (parseInt(standaloneAscii[1], 10) / parseInt(standaloneAscii[2], 10)) + standaloneAscii[3];
  }
  
  const match = text.match(new RegExp(`^([\\d.]+)\\s*(${UNITS_PATTERN})\\b\\s*(?:of\\s+)?(.+)`, 'i'));
  
  if (match) {
    let quantity = parseFloat(match[1]) || 1;
    
    return {
      quantity: quantity,
      unit: (match[2] || '').toLowerCase().trim(),
      name: (match[3] || text).trim()
    };
  }

  const numOnly = text.match(/^([\d.]+)\s+(.+)$/);
  if (numOnly) {
    return {
      quantity: parseFloat(numOnly[1]) || 1,
      unit: '',
      name: numOnly[2].trim()
    };
  }
  
  return { quantity: 1, unit: '', name: text, isFallback: true };
}

window.calculateNutrition = calculateNutrition;
window.loadCachedNutrition = loadCachedNutrition;

// ===== AISLE MEMORY SYSTEM =====
const DEFAULT_AISLE_KEYWORDS = {
  'Produce': {
    keywords: ['apple', 'banana', 'orange', 'lemon', 'lime', 'grape', 'berry', 'strawberry', 'blueberry', 'raspberry', 'blackberry', 'mango', 'pineapple', 'watermelon', 'melon', 'peach', 'plum', 'pear', 'cherry', 'kiwi', 'avocado', 'tomato', 'potato', 'onion', 'garlic', 'ginger', 'carrot', 'celery', 'cucumber', 'lettuce', 'spinach', 'kale', 'cabbage', 'broccoli', 'cauliflower', 'pepper', 'capsicum', 'zucchini', 'eggplant', 'mushroom', 'corn', 'bean', 'pea', 'asparagus', 'artichoke', 'beetroot', 'radish', 'turnip', 'parsnip', 'leek', 'shallot', 'spring onion', 'scallion', 'herb', 'basil', 'parsley', 'cilantro', 'coriander', 'mint', 'thyme', 'rosemary', 'oregano', 'dill', 'chive', 'sage', 'salad', 'greens', 'arugula', 'rocket', 'bok choy', 'pak choi', 'fennel', 'squash', 'pumpkin', 'sweet potato', 'yam'],
    aliases: ['fruit', 'vegetable', 'veg', 'veggie', 'fresh', 'produce']
  },
  'Meat & Seafood': {
    keywords: ['beef', 'steak', 'mince', 'ground beef', 'chicken', 'pork', 'lamb', 'veal', 'turkey', 'duck', 'bacon', 'ham', 'sausage', 'salami', 'prosciutto', 'pepperoni', 'chorizo', 'fish', 'salmon', 'tuna', 'cod', 'snapper', 'barramundi', 'trout', 'mackerel', 'sardine', 'anchovy', 'prawn', 'shrimp', 'crab', 'lobster', 'mussel', 'oyster', 'clam', 'squid', 'calamari', 'octopus', 'scallop', 'fillet', 'cutlet', 'chop', 'rib', 'roast', 'brisket', 'sirloin', 'tenderloin', 'drumstick', 'thigh', 'breast', 'wing', 'liver', 'kidney'],
    aliases: ['meat', 'seafood', 'poultry', 'deli', 'butcher']
  },
  'Dairy & Eggs': {
    keywords: ['milk', 'cream', 'cheese', 'cheddar', 'mozzarella', 'parmesan', 'feta', 'brie', 'camembert', 'ricotta', 'cottage cheese', 'cream cheese', 'butter', 'margarine', 'yogurt', 'yoghurt', 'egg', 'sour cream', 'whipping cream', 'double cream', 'half and half', 'buttermilk', 'kefir', 'ghee', 'custard'],
    aliases: ['dairy', 'refrigerated']
  },
  'Bakery': {
    keywords: ['bread', 'loaf', 'baguette', 'ciabatta', 'sourdough', 'rye', 'roll', 'bun', 'bagel', 'croissant', 'muffin', 'scone', 'pastry', 'danish', 'donut', 'doughnut', 'cake', 'cupcake', 'pie', 'tart', 'cookie', 'biscuit', 'cracker', 'pretzel', 'pita', 'naan', 'flatbread', 'tortilla', 'wrap', 'brioche', 'focaccia', 'crumpet', 'english muffin', 'waffle', 'pancake mix'],
    aliases: ['bakery', 'baked goods', 'baked']
  },
  'Frozen': {
    keywords: ['frozen pizza', 'ice cream', 'gelato', 'sorbet', 'frozen vegetable', 'frozen fruit', 'frozen berry', 'frozen pea', 'frozen corn', 'frozen fish', 'fish finger', 'frozen chip', 'frozen fry', 'frozen meal', 'frozen dinner', 'frozen pie', 'frozen pastry', 'puff pastry', 'phyllo', 'filo', 'frozen dessert', 'frozen yogurt', 'popsicle', 'ice block', 'frozen dumpling', 'frozen dim sim'],
    aliases: ['frozen', 'freezer']
  },
  'Pantry': {
    keywords: ['rice', 'pasta', 'noodle', 'spaghetti', 'penne', 'fettuccine', 'macaroni', 'lasagna', 'flour', 'sugar', 'salt', 'pepper', 'spice', 'seasoning', 'oil', 'olive oil', 'vegetable oil', 'coconut oil', 'sesame oil', 'vinegar', 'sauce', 'soy sauce', 'fish sauce', 'oyster sauce', 'worcestershire', 'ketchup', 'mayonnaise', 'mustard', 'stock', 'broth', 'bouillon', 'canned', 'tin', 'tomato paste', 'passata', 'coconut milk', 'coconut cream', 'curry paste', 'peanut butter', 'jam', 'jelly', 'honey', 'maple syrup', 'golden syrup', 'treacle', 'molasses', 'cocoa', 'chocolate chip', 'vanilla', 'extract', 'baking powder', 'baking soda', 'bicarbonate', 'yeast', 'cornstarch', 'cornflour', 'breadcrumb', 'panko', 'cereal', 'oat', 'muesli', 'granola', 'nut', 'almond', 'walnut', 'cashew', 'peanut', 'pistachio', 'macadamia', 'hazelnut', 'pecan', 'seed', 'sunflower', 'pumpkin seed', 'chia', 'flax', 'lentil', 'chickpea', 'kidney bean', 'black bean', 'cannellini', 'dried fruit', 'raisin', 'sultana', 'cranberry', 'apricot', 'date', 'fig', 'prune'],
    aliases: ['pantry', 'dry goods', 'canned goods', 'staples']
  },
  'Beverages': {
    keywords: ['water', 'juice', 'orange juice', 'apple juice', 'soda', 'soft drink', 'cola', 'lemonade', 'ginger ale', 'tonic', 'sparkling', 'mineral water', 'tea', 'coffee', 'espresso', 'latte', 'cappuccino', 'hot chocolate', 'energy drink', 'sports drink', 'smoothie', 'milkshake', 'beer', 'wine', 'cider', 'champagne', 'prosecco', 'vodka', 'gin', 'rum', 'whiskey', 'whisky', 'tequila', 'brandy', 'liqueur', 'cocktail'],
    aliases: ['beverage', 'drink', 'drinks', 'alcohol', 'liquor']
  },
  'Snacks': {
    keywords: ['chip', 'crisp', 'popcorn', 'pretzel', 'nut mix', 'trail mix', 'granola bar', 'protein bar', 'chocolate', 'candy', 'sweet', 'lolly', 'gummy', 'licorice', 'toffee', 'caramel', 'fudge', 'nougat', 'marshmallow', 'rice cake', 'cracker', 'cheese puff', 'corn chip', 'tortilla chip', 'dip', 'salsa', 'guacamole', 'hummus'],
    aliases: ['snack', 'snacks', 'confectionery', 'candy']
  },
  'Condiments & Sauces': {
    keywords: ['ketchup', 'tomato sauce', 'bbq sauce', 'barbecue sauce', 'hot sauce', 'chili sauce', 'sriracha', 'tabasco', 'mayo', 'mayonnaise', 'aioli', 'mustard', 'dijon', 'relish', 'pickle', 'gherkin', 'olive', 'caper', 'chutney', 'salsa', 'pesto', 'tahini', 'hoisin', 'teriyaki', 'marinade', 'dressing', 'vinaigrette', 'ranch', 'caesar', 'italian dressing', 'balsamic', 'mirin', 'sake'],
    aliases: ['condiment', 'sauce', 'dressing', 'spread']
  },
  'Health & Beauty': {
    keywords: ['shampoo', 'conditioner', 'soap', 'body wash', 'lotion', 'moisturizer', 'sunscreen', 'deodorant', 'toothpaste', 'toothbrush', 'floss', 'mouthwash', 'razor', 'shaving cream', 'tissue', 'toilet paper', 'paper towel', 'cotton', 'band aid', 'bandage', 'medicine', 'vitamin', 'supplement', 'painkiller', 'aspirin', 'ibuprofen'],
    aliases: ['health', 'beauty', 'personal care', 'hygiene', 'pharmacy']
  },
  'Household': {
    keywords: ['detergent', 'laundry', 'fabric softener', 'bleach', 'cleaner', 'disinfectant', 'dish soap', 'dishwasher tablet', 'sponge', 'scrubber', 'brush', 'mop', 'broom', 'garbage bag', 'trash bag', 'bin liner', 'foil', 'aluminum foil', 'plastic wrap', 'cling wrap', 'ziplock', 'sandwich bag', 'paper plate', 'paper cup', 'napkin', 'candle', 'air freshener', 'battery', 'light bulb'],
    aliases: ['household', 'cleaning', 'home', 'kitchen supplies']
  }
};

function normalizeItemName(name) {
  if (!name || typeof name !== 'string') return '';
  
  let normalized = name.toLowerCase().trim();
  
  normalized = normalized.replace(/[^a-z0-9\s]/g, ' ');
  normalized = normalized.replace(/\s+/g, ' ').trim();
  
  const isProtected = DESCRIPTOR_PROTECTED_PHRASES.some(p => normalized.includes(p));
  const descriptorsToRemove = ['fresh', 'organic', 'free range', 'grass fed', 'natural', 'raw', 'cooked', 'dried', 'smoked', 'sliced', 'diced', 'chopped', 'minced', 'whole', 'half', 'large', 'small', 'medium', 'extra', 'premium', 'regular', 'lite', 'low fat', 'fat free', 'sugar free', 'gluten free', 'vegan', 'vegetarian'].concat(isProtected ? [] : ['light']);
  
  descriptorsToRemove.forEach(desc => {
    normalized = normalized.replace(new RegExp('\\b' + desc + '\\b', 'g'), '');
  });
  normalized = normalized.replace(/\s+/g, ' ').trim();
  
  const irregularPlurals = {
    'tomatoes': 'tomato',
    'potatoes': 'potato',
    'berries': 'berry',
    'strawberries': 'strawberry',
    'blueberries': 'blueberry',
    'raspberries': 'raspberry',
    'blackberries': 'blackberry',
    'cherries': 'cherry',
    'leaves': 'leaf',
    'loaves': 'loaf',
    'halves': 'half',
    'knives': 'knife',
    'wives': 'wife',
    'lives': 'life',
    'selves': 'self',
    'shelves': 'shelf',
    'wolves': 'wolf',
    'calves': 'calf',
    'elves': 'elf',
    'mice': 'mouse',
    'geese': 'goose',
    'teeth': 'tooth',
    'feet': 'foot',
    'men': 'man',
    'women': 'woman',
    'children': 'child',
    'people': 'person',
    'fish': 'fish',
    'sheep': 'sheep',
    'deer': 'deer',
    'species': 'species',
    'series': 'series'
  };
  
  const words = normalized.split(' ');
  const singularized = words.map(word => {
    if (irregularPlurals[word]) {
      return irregularPlurals[word];
    }
    if (word.endsWith('ies') && word.length > 4) {
      return word.slice(0, -3) + 'y';
    }
    if (word.endsWith('es') && (word.endsWith('shes') || word.endsWith('ches') || word.endsWith('xes') || word.endsWith('zes') || word.endsWith('sses'))) {
      return word.slice(0, -2);
    }
    if (word.endsWith('s') && word.length > 2 && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
      return word.slice(0, -1);
    }
    return word;
  });
  
  return singularized.join(' ');
}

function resolveAisleForItem(itemName) {
  if (!itemName || typeof itemName !== 'string') return null;
  
  const itemKey = itemName.toLowerCase().trim();
  
  if (rememberedAisles && rememberedAisles[itemKey]) {
    console.log(`🏷️ Using remembered aisle for "${itemName}": ${rememberedAisles[itemKey]}`);
    return rememberedAisles[itemKey];
  }
  
  const normalized = normalizeItemName(itemName);
  const tokens = normalized.split(' ').filter(t => t.length > 0);
  
  for (const [aisle, data] of Object.entries(DEFAULT_AISLE_KEYWORDS)) {
    for (const keyword of data.keywords) {
      if (normalized === keyword || normalized.includes(keyword)) {
        console.log(`🏷️ Auto-assigned "${itemName}" to ${aisle} (matched keyword: ${keyword})`);
        return aisle;
      }
      for (const token of tokens) {
        if (token === keyword || keyword.includes(token) || token.includes(keyword)) {
          if (token.length >= 3) {
            console.log(`🏷️ Auto-assigned "${itemName}" to ${aisle} (token match: ${token} ~ ${keyword})`);
            return aisle;
          }
        }
      }
    }
    
    for (const alias of data.aliases || []) {
      if (normalized.includes(alias)) {
        console.log(`🏷️ Auto-assigned "${itemName}" to ${aisle} (matched alias: ${alias})`);
        return aisle;
      }
    }
  }
  
  console.log(`🏷️ No aisle match for "${itemName}", leaving unassigned`);
  return null;
}

function rememberAisleMapping(itemName, aisle) {
  if (!itemName || typeof itemName !== 'string') return;
  
  const itemKey = itemName.toLowerCase().trim();
  
  if (!rememberedAisles || typeof rememberedAisles !== 'object') {
    rememberedAisles = {};
  }
  
  rememberedAisles[itemKey] = aisle;
  console.log(`📝 Remembered aisle mapping: "${itemName}" → ${aisle}`);
  
  saveData();
}

// ===== RECIPE SYSTEM =====
let recipes = [];
let currentRecipe = null;
let currentRecipeServings = 2;
let _lastIngredientCostStatuses = [];
let currentRecipeTab = 'ingredients';
let tabScrollPositions = { ingredients: 0, instructions: 0, notes: 0, nutrition: 0 };

// Recipe structure template
function createRecipe(data = {}) {
  return {
    id: data.id || Date.now().toString(),
    title: data.title || '',
    image: data.image || '',
    cookingTime: data.cookingTime !== undefined ? data.cookingTime : null,
    defaultServings: data.defaultServings || 2,
    ingredients: data.ingredients || [],
    instructions: data.instructions || [],
    notes: data.notes || '',
    saved: data.saved || false
  };
}

// Create ingredient object
function createIngredient(name, quantity, unit, baseQuantity = null) {
  return { 
    name, 
    quantity, 
    unit,
    baseQuantity: baseQuantity !== null ? baseQuantity : quantity
  };
}

// Load recipes from localStorage
function loadRecipes() {
  try {
    const savedRecipes = localStorage.getItem('recipes');
    if (savedRecipes) {
      recipes = JSON.parse(savedRecipes);
      // Normalize notes: convert various old formats to proper arrays
      recipes.forEach(recipe => {
        if (typeof recipe.notes === 'string' && recipe.notes.trim()) {
          // Old string format - split by newlines
          recipe.notes = recipe.notes.split(/\n+/).map(n => n.trim()).filter(n => n);
        } else if (Array.isArray(recipe.notes) && recipe.notes.length === 1 && typeof recipe.notes[0] === 'string') {
          // Single-element array that might contain comma-concatenated notes
          const singleNote = recipe.notes[0];
          // Check if it looks like concatenated notes (contains sentence-ending patterns followed by comma)
          if (singleNote.includes('.,') || singleNote.includes('?,') || singleNote.includes('!,')) {
            // Split on period/question/exclamation followed by comma
            recipe.notes = singleNote.split(/([.!?]),\s*/).reduce((acc, part, i, arr) => {
              if (i % 2 === 0 && part.trim()) {
                // Add the punctuation back if there's a following punctuation mark
                const fullNote = part.trim() + (arr[i + 1] || '');
                if (fullNote.trim()) acc.push(fullNote.trim());
              }
              return acc;
            }, []);
          }
        } else if (!Array.isArray(recipe.notes)) {
          recipe.notes = [];
        }
        
        // Migration: Add baseQuantity to ingredients that don't have it
        const defaultServings = recipe.defaultServings || 2;
        if (recipe.ingredients && Array.isArray(recipe.ingredients)) {
          recipe.ingredients.forEach(ing => {
            if (ing.baseQuantity === undefined || ing.baseQuantity === null) {
              // Only set baseQuantity for ingredients with valid numeric quantities
              // Leave null for "to taste" or unspecified ingredients
              if (ing.quantity !== null && ing.quantity !== undefined && !isNaN(ing.quantity) && isFinite(ing.quantity)) {
                ing.baseQuantity = ing.quantity / defaultServings;
              } else {
                ing.baseQuantity = null;
              }
            }
          });
        }
      });
      console.log('📖 Recipes loaded:', recipes.length);
    }
  } catch (e) {
    console.error('Error loading recipes:', e);
    recipes = [];
  }
  return recipes;
}

function syncCustomMealsFromRecipes() {
  if (!Array.isArray(recipes) || recipes.length === 0) return;
  if (!Array.isArray(customMeals)) customMeals = [];
  let changed = false;

  recipes.forEach(recipe => {
    if (!recipe || !recipe.title || !recipe.ingredients || recipe.ingredients.length === 0) return;
    const existing = customMeals.find(cm => cm.name === recipe.title || cm.id === recipe.id);
    if (!existing) {
      customMeals.push({
        id: recipe.id || Date.now() + Math.random(),
        name: recipe.title,
        ingredients: recipe.ingredients.map(ing => ({
          name: ing.name,
          quantity: ing.quantity,
          unit: ing.unit || '',
          aisle: ing.aisle || '',
          baseQuantity: ing.baseQuantity,
          ingredient_key: ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim())
        })),
        servings: recipe.defaultServings || 2,
        defaultServings: recipe.defaultServings || 2,
        cookingTime: recipe.cookingTime || null,
        instructions: recipe.instructions || [],
        notes: recipe.notes || [],
        totalMealCost: recipe.totalMealCost || 0,
        costPerServing: recipe.costPerServing || 0,
        dateAdded: recipe.dateAdded || Date.now(),
        favorite: recipe.favorite || false
      });
      changed = true;
    }
  });

  customMeals.forEach(cm => {
    if (!cm || !cm.name) return;
    const recipe = recipes.find(r => r.title === cm.name);
    if (!recipe || !recipe.ingredients || recipe.ingredients.length === 0) return;
    const recipeServings = recipe.defaultServings || 2;
    if (cm.servings !== recipeServings || cm.defaultServings !== recipeServings) {
      cm.servings = recipeServings;
      cm.defaultServings = recipeServings;
      changed = true;
    }
    cm.ingredients = recipe.ingredients.map(ing => ({
      name: ing.name,
      quantity: ing.quantity,
      unit: ing.unit || '',
      aisle: ing.aisle || '',
      baseQuantity: ing.baseQuantity,
      ingredient_key: ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim())
    }));
    if (recipe.cookingTime != null) cm.cookingTime = recipe.cookingTime;
    if (recipe.instructions) cm.instructions = recipe.instructions;
    if (recipe.notes) cm.notes = recipe.notes;
    cm.totalMealCost = recipe.totalMealCost || 0;
    cm.costPerServing = recipe.costPerServing || 0;
    changed = true;
  });
  if (changed) {
    try { localStorage.setItem('customMeals', JSON.stringify(customMeals)); } catch(e) {}
  }
}

function recomputeAllMealCosts() {
  recipes.forEach(r => {
    if (r && r.ingredients && r.ingredients.length > 0) updateMealCost(r);
  });
  saveRecipes();
  customMeals.forEach(cm => {
    if (cm && cm.ingredients && cm.ingredients.length > 0) updateMealCost(cm);
  });
  try { localStorage.setItem('customMeals', JSON.stringify(customMeals)); } catch(e) {}
}

// Save recipes to localStorage
function saveRecipes() {
  try {
    localStorage.setItem('recipes', JSON.stringify(recipes));
    console.log('📖 Recipes saved:', recipes.length);
  } catch (e) {
    console.error('Error saving recipes:', e);
  }
}

// Add a new recipe
function addRecipe(recipeData) {
  const recipe = createRecipe(recipeData);
  recipes.push(recipe);
  saveRecipes();
  return recipe;
}

// Update an existing recipe
function updateRecipe(recipeId, updates) {
  const index = recipes.findIndex(r => r.id === recipeId);
  if (index !== -1) {
    recipes[index] = { ...recipes[index], ...updates };
    saveRecipes();
    return recipes[index];
  }
  return null;
}

// Delete a recipe
function deleteRecipe(recipeId) {
  const index = recipes.findIndex(r => r.id === recipeId);
  if (index !== -1) {
    recipes.splice(index, 1);
    saveRecipes();
    return true;
  }
  return false;
}

// Get recipe by ID
function getRecipeById(recipeId) {
  return recipes.find(r => r.id === recipeId) || null;
}

// Toggle saved/favourite status
function toggleRecipeSaved(recipeId) {
  console.log('Toggle recipe saved called with ID:', recipeId);
  console.log('Current recipe:', currentRecipe);
  
  if (!recipeId && currentRecipe) {
    recipeId = currentRecipe.id;
  }
  
  const recipe = getRecipeById(recipeId);
  console.log('Found recipe:', recipe);
  
  if (recipe) {
    recipe.saved = !recipe.saved;
    console.log('Recipe saved updated to:', recipe.saved);
    saveRecipes();
    updateSaveButtonState(recipe.saved);
    
    // Sync with meal favourites
    mealFavourites[recipe.title] = recipe.saved;
    saveMealFavourites();
    
    return recipe.saved;
  }
  console.log('Recipe not found');
  return false;
}

// Update save button UI state
function updateSaveButtonState(isSaved) {
  console.log('Updating save button state to:', isSaved);
  const saveBtn = document.getElementById('recipe-save-btn');
  if (saveBtn) {
    saveBtn.dataset.saved = isSaved ? 'true' : 'false';
    const heartPath = saveBtn.querySelector('.heart-path');
    console.log('Heart path element:', heartPath);
    if (heartPath) {
      heartPath.setAttribute('class', isSaved ? 'heart-path filled' : 'heart-path empty');
      console.log('Updated heart path class to:', heartPath.getAttribute('class'));
    }
  }
}

// ===== DROPDOWN MENUS FOR COOKING TIME & SERVINGS =====
function initializeDropdowns() {
  const cookingTimeDropdown = document.getElementById('cooking-time-dropdown');
  const servingsDropdown = document.getElementById('servings-dropdown');
  const cookingTimeMenu = document.getElementById('cooking-time-menu');
  const servingsMenu = document.getElementById('servings-menu');
  
  // Exit if elements don't exist yet
  if (!cookingTimeDropdown || !servingsDropdown || !cookingTimeMenu || !servingsMenu) return;
  
  cookingTimeMenu.innerHTML = '';
  const noneItem = document.createElement('div');
  noneItem.className = 'dropdown-menu-item';
  noneItem.textContent = '—';
  noneItem.dataset.value = '0';
  noneItem.addEventListener('click', (e) => {
    e.stopPropagation();
    selectCookingTime(null);
  });
  cookingTimeMenu.appendChild(noneItem);
  for (let mins = 5; mins <= 120; mins += 5) {
    const item = document.createElement('div');
    item.className = 'dropdown-menu-item';
    item.textContent = mins + ' mins';
    item.dataset.value = mins;
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      selectCookingTime(mins);
    });
    cookingTimeMenu.appendChild(item);
  }
  
  // Populate servings options (1-5)
  servingsMenu.innerHTML = '';
  for (let s = 1; s <= 5; s++) {
    const item = document.createElement('div');
    item.className = 'dropdown-menu-item';
    item.textContent = s + (s === 1 ? ' serving' : ' servings');
    item.dataset.value = s;
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      selectServings(s);
    });
    servingsMenu.appendChild(item);
  }
  
  // Toggle dropdowns on click
  cookingTimeDropdown.addEventListener('click', (e) => {
    e.stopPropagation();
    servingsDropdown.classList.remove('open');
    cookingTimeDropdown.classList.toggle('open');
    highlightCurrentValue('cooking-time');
  });
  
  servingsDropdown.addEventListener('click', (e) => {
    e.stopPropagation();
    cookingTimeDropdown.classList.remove('open');
    servingsDropdown.classList.toggle('open');
    highlightCurrentValue('servings');
  });
  
  // Close dropdowns when clicking outside
  document.addEventListener('click', () => {
    cookingTimeDropdown.classList.remove('open');
    servingsDropdown.classList.remove('open');
  });
}

function highlightCurrentValue(type) {
  if (type === 'cooking-time') {
    const menu = document.getElementById('cooking-time-menu');
    const currentTime = currentRecipe?.cookingTime;
    menu.querySelectorAll('.dropdown-menu-item').forEach(item => {
      if (currentTime == null) {
        item.classList.toggle('selected', item.dataset.value === '0');
      } else {
        item.classList.toggle('selected', parseInt(item.dataset.value) === currentTime);
      }
    });
  } else {
    const menu = document.getElementById('servings-menu');
    const currentServings = currentRecipe?.defaultServings || 2;
    menu.querySelectorAll('.dropdown-menu-item').forEach(item => {
      item.classList.toggle('selected', parseInt(item.dataset.value) === currentServings);
    });
  }
}

function selectCookingTime(mins) {
  if (!currentRecipe) return;
  
  currentRecipe.cookingTime = mins;
  document.getElementById('recipe-cooking-time').textContent = mins ? mins + ' mins' : '—';
  document.getElementById('cooking-time-dropdown').classList.remove('open');
  
  // Save to localStorage
  saveRecipes();
  saveRecipeCookingTimeToMeal(mins);
}

function selectServings(servings) {
  if (!currentRecipe) return;
  
  currentRecipe.defaultServings = servings;
  currentRecipe.servings = servings;
  currentRecipeServings = servings;
  document.getElementById('recipe-servings-display').textContent = servings + (servings === 1 ? ' serving' : ' servings');
  document.getElementById('servings-dropdown').classList.remove('open');
  
  if (currentRecipe.ingredients && Array.isArray(currentRecipe.ingredients)) {
    currentRecipe.ingredients.forEach(ing => {
      if (ing.baseQuantity !== undefined && ing.baseQuantity !== null && !isNaN(ing.baseQuantity) && isFinite(ing.baseQuantity)) {
        ing.quantity = ing.baseQuantity * servings;
      }
    });
  }
  
  updateMealCost(currentRecipe);
  renderIngredients();
  saveRecipes();
  
  const customIndex = customMeals.findIndex(m => m.id === currentRecipe.id || m.name === currentRecipe.title);
  if (customIndex !== -1) {
    customMeals[customIndex].servings = servings;
    customMeals[customIndex].defaultServings = servings;
    customMeals[customIndex].ingredients = currentRecipe.ingredients.map(ing => ({
      name: ing.name,
      quantity: ing.quantity,
      unit: ing.unit || '',
      aisle: ing.aisle || '',
      baseQuantity: ing.baseQuantity,
      ingredient_key: ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim())
    }));
    updateMealCost(customMeals[customIndex]);
    localStorage.setItem('customMeals', JSON.stringify(customMeals));
  }
  
  // Auto-recalculate nutrition if on nutrition tab
  if (currentRecipeTab === 'nutrition') {
    calculateNutrition();
  }
}

function saveRecipeCookingTimeToMeal(cookingTime) {
  // Update the corresponding meal if it exists
  if (currentRecipe) {
    const customIndex = customMeals.findIndex(m => m.name === currentRecipe.title);
    if (customIndex !== -1) {
      customMeals[customIndex].cookingTime = cookingTime;
      localStorage.setItem('customMeals', JSON.stringify(customMeals));
    }
  }
}

// Initialize dropdowns when DOM is ready
document.addEventListener('DOMContentLoaded', initializeDropdowns);

// Track which ingredient is being edited
let currentEditingIngredientIndex = null;

// Render ingredients (no scaling)
function renderIngredients() {
  const container = document.getElementById('recipe-ingredients-list');
  if (!container || !currentRecipe) return;
  
  container.innerHTML = '';
  
  // Show/hide tap-to-edit hint based on whether there are ingredients
  const ingredientsTab = document.getElementById('recipe-ingredients');
  const ingredientsHint = ingredientsTab?.querySelector('.tap-to-edit-hint');
  if (ingredientsHint) {
    ingredientsHint.style.display = currentRecipe.ingredients.length > 0 ? 'block' : 'none';
  }
  
  const costServings = currentRecipe.servings || currentRecipe.defaultServings || 2;
  _lastIngredientCostStatuses = getIngredientCostStatuses(currentRecipe);
  console.log(
    `[DETAIL-COST] renderIngredients "${currentRecipe.title}" | READ stored: totalMealCost=$${(currentRecipe.totalMealCost || 0).toFixed(2)} costPerServing=$${(currentRecipe.costPerServing || 0).toFixed(2)}` +
    ` | servings=${costServings} | currentRecipe.servings=${currentRecipe.servings} currentRecipe.defaultServings=${currentRecipe.defaultServings}` +
    ` | ingCount=${currentRecipe.ingredients.length}`
  );

  if (currentRecipe.costPerServing > 0) {
    const totalRow = document.createElement('li');
    totalRow.className = 'recipe-ingredient-item recipe-cost-total-row';
    totalRow.innerHTML = `<span class="ingredient-name" style="font-weight:600;color:#2D2D2D;">Estimate per serving</span><span class="ingredient-qty" style="font-weight:600;color:#2D2D2D;">$${currentRecipe.costPerServing.toFixed(2)}</span>`;
    container.appendChild(totalRow);

    const breakdownToggle = document.createElement('li');
    breakdownToggle.style.cursor = 'pointer';
    breakdownToggle.style.textAlign = 'center';
    breakdownToggle.style.padding = '8px 0';
    breakdownToggle.style.borderBottom = '1px solid #eee';
    breakdownToggle.innerHTML = `<span style="font-size:13px;color:#F7941D;font-weight:500;">Show cost breakdown ▾</span>`;
    const breakdownWrap = document.createElement('div');
    breakdownWrap.style.display = 'none';
    breakdownWrap.style.webkitUserSelect = 'text';
    breakdownWrap.style.userSelect = 'text';

    let breakdownTotal = 0;
    _lastIngredientCostStatuses.forEach((s, i) => {
      const ing = currentRecipe.ingredients[i];
      if (!ing) return;
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.justifyContent = 'space-between';
      row.style.padding = '7px 0';
      row.style.borderBottom = '1px solid #eee';
      row.style.fontSize = '13px';
      row.style.color = '#666';
      if (s.status === 'excluded') {
        row.innerHTML = `<span>${ing.name}</span><span style="color:#aaa;">excluded</span>`;
      } else if (s.cost !== null && s.cost !== undefined) {
        breakdownTotal += s.cost;
        row.innerHTML = `<span>${ing.name}</span><span>$${s.cost.toFixed(2)}</span>`;
      } else {
        row.innerHTML = `<span>${ing.name}</span><span style="color:#aaa;">no price</span>`;
      }
      breakdownWrap.appendChild(row);
    });

    const totalRow2 = document.createElement('div');
    totalRow2.style.display = 'flex';
    totalRow2.style.justifyContent = 'space-between';
    totalRow2.style.padding = '8px 0';
    totalRow2.style.fontSize = '13px';
    totalRow2.style.fontWeight = '600';
    totalRow2.style.color = '#2D2D2D';
    totalRow2.innerHTML = `<span>Total</span><span>$${breakdownTotal.toFixed(2)}</span>`;
    breakdownWrap.appendChild(totalRow2);

    breakdownToggle.addEventListener('click', () => {
      const open = breakdownWrap.style.display !== 'none';
      breakdownWrap.style.display = open ? 'none' : 'block';
      breakdownToggle.innerHTML = `<span style="font-size:13px;color:#F7941D;font-weight:500;">${open ? 'Show' : 'Hide'} cost breakdown ${open ? '▾' : '▴'}</span>`;
    });

    container.appendChild(breakdownToggle);
    container.appendChild(breakdownWrap);
  }

  currentRecipe.ingredients.forEach((ing, index) => {
    let qty = '';
    if (ing.quantity) {
      qty = formatQuantityAsFraction(ing.quantity);
    }
    const unit = ing.unit || '';
    const isToTaste = unit.toLowerCase() === 'to taste';
    const qtyDisplay = isToTaste ? '' : (unit ? `${qty} ${unit}` : (qty ? qty : ''));
    const item = document.createElement('li');
    item.className = 'recipe-ingredient-item';
    item.style.cursor = 'pointer';
    item.innerHTML = `<span class="ingredient-name">${ing.name}</span><span class="ingredient-qty">${qtyDisplay}</span>`;
    item.addEventListener('click', () => openEditIngredientModal(index));
    container.appendChild(item);
  });
  
  const addRow = document.createElement('li');
  addRow.className = 'recipe-ingredient-item recipe-add-row';
  addRow.style.cursor = 'pointer';
  addRow.innerHTML = '<span class="ingredient-name" style="color:#F7941D;"><span style="font-weight:600;margin-right:5px;">+</span>Add ingredient</span>';
  addRow.addEventListener('click', () => openEditIngredientModal(null));
  container.appendChild(addRow);
}

function highlightIngredientInRecipe(groceryItemName) {
  const container = document.getElementById('recipe-ingredients-list');
  if (!container || !groceryItemName) return;
  
  const normalizedGrocery = groceryItemName.toLowerCase().trim();
  const groceryNorm = typeof normalizeIngredientName === 'function' 
    ? normalizeIngredientName(normalizedGrocery).groceryName.toLowerCase() 
    : normalizedGrocery;
  const items = container.querySelectorAll('.recipe-ingredient-item');
  
  let bestMatch = null;
  let bestScore = 0;
  
  items.forEach(item => {
    const nameEl = item.querySelector('.ingredient-name');
    if (!nameEl) return;
    const ingName = nameEl.textContent.toLowerCase().trim();
    const ingNorm = typeof normalizeIngredientName === 'function'
      ? normalizeIngredientName(ingName).groceryName.toLowerCase()
      : ingName;
    
    if (ingName === normalizedGrocery || ingNorm === groceryNorm) {
      bestMatch = item;
      bestScore = 100;
      return;
    }
    
    if (ingName.includes(normalizedGrocery) || normalizedGrocery.includes(ingName) ||
        ingNorm.includes(groceryNorm) || groceryNorm.includes(ingNorm)) {
      const score = 85;
      if (score > bestScore) {
        bestMatch = item;
        bestScore = score;
      }
    }
    
    const ingWords = ingNorm.split(/\s+/);
    const groceryWords = groceryNorm.split(/\s+/);
    const overlap = groceryWords.filter(gw => 
      ingWords.some(iw => iw === gw || iw.endsWith(gw) || gw.endsWith(iw))
    );
    if (overlap.length > 0) {
      const score = (overlap.length / groceryWords.length) * 70;
      if (score > bestScore) {
        bestMatch = item;
        bestScore = score;
      }
    }
  });
  
  if (bestMatch && bestScore >= 30) {
    bestMatch.scrollIntoView({ behavior: 'smooth', block: 'center' });
    bestMatch.classList.add('ingredient-highlight-flash');
    console.log('✨ Ingredient highlighted in recipe:', groceryItemName, '→', bestMatch.querySelector('.ingredient-name')?.textContent);
    setTimeout(() => {
      bestMatch.classList.remove('ingredient-highlight-flash');
    }, 1700);
  } else {
    console.log('⚠️ No ingredient match found for:', groceryItemName, '(normalized:', groceryNorm + ')');
  }
}

// Insert inline editable row for new ingredient
function insertInlineIngredientRow() {
  const container = document.getElementById('recipe-ingredients-list');
  const addBtnWrapper = container.querySelector('.inline-add-btn-wrapper');
  if (!container || !addBtnWrapper) return;
  
  // Remove any existing inline add row
  const existingRow = container.querySelector('.inline-add-row');
  if (existingRow) existingRow.remove();
  
  // Create inline row
  const row = document.createElement('li');
  row.className = 'inline-add-row';
  row.innerHTML = `
    <input type="text" class="name-input" placeholder="Ingredient name" />
    <input type="text" class="qty-input" placeholder="Qty" />
    <input type="text" class="unit-input" placeholder="Unit" />
  `;
  
  // Insert before the add button wrapper
  container.insertBefore(row, addBtnWrapper);
  
  // Scroll the row into view and auto-focus
  const nameInput = row.querySelector('.name-input');
  
  // Use requestAnimationFrame to ensure DOM is updated before scrolling
  requestAnimationFrame(() => {
    // Focus first to trigger keyboard on mobile
    nameInput.focus();
    
    // Then scroll the row into view with margin for keyboard
    setTimeout(() => {
      row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 150);
  });
  
  // Handle blur/enter to save or discard
  const handleSave = () => {
    const name = row.querySelector('.name-input').value.trim();
    const qtyRaw = row.querySelector('.qty-input').value.trim();
    const unit = row.querySelector('.unit-input').value.trim();
    
    if (name) {
      // Parse quantity - allow fractions and empty values
      let qty = null;
      if (qtyRaw) {
        // Try parsing fractions like "1/2" or Unicode fractions
        qty = parseFractionInput(qtyRaw);
      }
      
      // Add ingredient to recipe with baseQuantity
      const currentServings = currentRecipe.defaultServings || 2;
      const baseQty = qty !== null ? qty / currentServings : null;
      if (!currentRecipe.ingredients) currentRecipe.ingredients = [];
      const normResult = normalizeIngredientName(name);
      currentRecipe.ingredients.push({ name, quantity: qty, unit, aisle: '', baseQuantity: baseQty, ingredient_key: normResult.groceryName || name.toLowerCase().trim() });
      updateMealCost(currentRecipe);
      saveIngredientChangesToMeal();
      renderIngredients();
    } else {
      // Discard empty row
      row.remove();
    }
  };
  
  // Save on Enter key in any input
  row.querySelectorAll('input').forEach(input => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'Escape') {
        row.remove();
      }
    });
  });
  
  // Save on blur (with delay to allow tab between fields)
  let blurTimeout;
  row.querySelectorAll('input').forEach(input => {
    input.addEventListener('blur', () => {
      blurTimeout = setTimeout(() => {
        if (!row.contains(document.activeElement)) {
          handleSave();
        }
      }, 150);
    });
    input.addEventListener('focus', () => {
      clearTimeout(blurTimeout);
    });
  });
}

// Track whether we're in "add" mode vs "edit" mode
let isAddingNewIngredient = false;

// Open edit ingredient modal (also used for adding new ingredients)
function bestPriceUnitForIngredient(ingUnit) {
  const u = (ingUnit || '').toLowerCase().trim();
  if (!u) return 'kg';
  if (UNIT_TO_KG[u]) {
    return (u === 'kg' || u === 'kilogram' || u === 'kilograms') ? 'kg' : 'g';
  }
  if (UNIT_TO_L[u]) {
    return (u === 'l' || u === 'liter' || u === 'litre' || u === 'liters' || u === 'litres') ? 'L' : 'ml';
  }
  if (COUNTABLE_UNITS.has(u)) return 'each';
  return 'kg';
}

function _liveUpdateIngCost() { updateEditIngredientCostSummary(null, null); }

function _updatePriceVisibilityOnNameChange() {
  const name = document.getElementById('edit-ingredient-name')?.value || '';
  const excluded = isCostExcluded(name);
  const priceGroup = document.getElementById('edit-ingredient-price-group');
  const priceSourceEl = document.getElementById('edit-ingredient-price-source');
  if (priceGroup) priceGroup.style.display = excluded ? 'none' : '';
  if (priceSourceEl) priceSourceEl.style.display = excluded ? 'none' : '';
}

function openEditIngredientModal(index) {
  // Check if this is "add" mode (index is null or -1)
  if (index === null || index === -1) {
    isAddingNewIngredient = true;
    currentEditingIngredientIndex = null;
    
    // Clear form for new ingredient
    document.getElementById('edit-ingredient-name').value = '';
    document.getElementById('edit-ingredient-qty').value = '';
    document.getElementById('edit-ingredient-unit').value = '';
    document.getElementById('edit-ingredient-aisle').value = '';
    document.getElementById('edit-ingredient-price').value = '';
    document.getElementById('edit-ingredient-price-per-qty').value = 1;
    document.getElementById('edit-ingredient-price-unit').value = 'kg';
    setPriceCombinedFromValues('edit-ingredient-price-combined', 1, 'kg');
    const sourceElAdd = document.getElementById('edit-ingredient-price-source');
    if (sourceElAdd) sourceElAdd.innerHTML = '';
    
    // Update modal title and hide delete button
    const modalTitle = document.getElementById('edit-ingredient-modal-title');
    if (modalTitle) modalTitle.textContent = 'Add Ingredient';
    const deleteBtn = document.getElementById('delete-ingredient-btn');
    if (deleteBtn) deleteBtn.style.display = 'none';
  } else {
    // Edit mode
    if (!currentRecipe || !currentRecipe.ingredients[index]) return;
    
    isAddingNewIngredient = false;
    currentEditingIngredientIndex = index;
    const ing = currentRecipe.ingredients[index];
    
    document.getElementById('edit-ingredient-name').value = ing.name || '';
    document.getElementById('edit-ingredient-qty').value = ing.quantity || '';
    document.getElementById('edit-ingredient-unit').value = ing.unit || '';
    
    // Auto-suggest aisle based on ingredient name if not already set
    const currentAisle = ing.aisle || '';
    if (!currentAisle && ing.name) {
      const suggestedAisle = resolveAisleForItem(ing.name);
      document.getElementById('edit-ingredient-aisle').value = suggestedAisle || '';
    } else {
      document.getElementById('edit-ingredient-aisle').value = currentAisle;
    }
    
    const ingKey = ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim());
    const nk = normalizeKey(ingKey);
    const userPrice = ingredientPrices[nk];
    const sourceEl = document.getElementById('edit-ingredient-price-source');
    let resolvedPrice = null;
    let resolvedSource = '';
    const ingUnit = (ing.unit || '').toLowerCase().trim();
    const defaultPriceUnit = bestPriceUnitForIngredient(ingUnit);
    if (userPrice) {
      document.getElementById('edit-ingredient-price').value = '$' + parseFloat(userPrice.price).toFixed(2);
      document.getElementById('edit-ingredient-price-per-qty').value = userPrice.per_quantity || 1;
      document.getElementById('edit-ingredient-price-unit').value = userPrice.per_unit || defaultPriceUnit;
      setPriceCombinedFromValues('edit-ingredient-price-combined', userPrice.per_quantity || 1, userPrice.per_unit || defaultPriceUnit);
      resolvedPrice = userPrice;
      resolvedSource = 'user';
    } else {
      const defPrice = getDefaultIngredientPrice(nk);
      if (defPrice) {
        document.getElementById('edit-ingredient-price').value = '$' + parseFloat(defPrice.price).toFixed(2);
        document.getElementById('edit-ingredient-price-per-qty').value = defPrice.per_quantity || 1;
        document.getElementById('edit-ingredient-price-unit').value = defPrice.per_unit || defaultPriceUnit;
        setPriceCombinedFromValues('edit-ingredient-price-combined', defPrice.per_quantity || 1, defPrice.per_unit || defaultPriceUnit);
        resolvedPrice = defPrice;
        resolvedSource = defPrice.source === 'category_fallback' ? 'category_fallback' : 'default';
      } else {
        document.getElementById('edit-ingredient-price').value = '';
        document.getElementById('edit-ingredient-price-per-qty').value = 1;
        document.getElementById('edit-ingredient-price-unit').value = defaultPriceUnit;
        setPriceCombinedFromValues('edit-ingredient-price-combined', 1, defaultPriceUnit);
      }
    }
    if (sourceEl) {
      updateEditIngredientCostSummary(resolvedPrice, resolvedSource);
    }
    
    // Update modal title and show delete button
    const modalTitle = document.getElementById('edit-ingredient-modal-title');
    if (modalTitle) modalTitle.textContent = 'Edit Ingredient';
    const deleteBtn = document.getElementById('delete-ingredient-btn');
    if (deleteBtn) deleteBtn.style.display = 'block';
  }
  
  const nameInput = document.getElementById('edit-ingredient-name');
  nameInput.removeEventListener('blur', autoSuggestAisleOnNameChange);
  nameInput.addEventListener('blur', autoSuggestAisleOnNameChange);
  
  const qtyInput = document.getElementById('edit-ingredient-qty');
  const unitSelect = document.getElementById('edit-ingredient-unit');
  const priceInput = document.getElementById('edit-ingredient-price');
  const pricePerQtyInput = document.getElementById('edit-ingredient-price-per-qty');
  const priceUnitSelect = document.getElementById('edit-ingredient-price-unit');
  const priceCombinedSelect = document.getElementById('edit-ingredient-price-combined');
  [qtyInput, priceInput, pricePerQtyInput].forEach(el => { if (el) { el.removeEventListener('input', _liveUpdateIngCost); el.addEventListener('input', _liveUpdateIngCost); } });
  [unitSelect, priceUnitSelect, priceCombinedSelect].forEach(el => { if (el) { el.removeEventListener('change', _liveUpdateIngCost); el.addEventListener('change', _liveUpdateIngCost); } });
  
  const priceGroup = document.getElementById('edit-ingredient-price-group');
  const priceSourceEl = document.getElementById('edit-ingredient-price-source');
  const currentName = document.getElementById('edit-ingredient-name').value;
  const excluded = isCostExcluded(currentName);
  if (priceGroup) priceGroup.style.display = excluded ? 'none' : '';
  if (priceSourceEl) priceSourceEl.style.display = excluded ? 'none' : '';
  
  nameInput.removeEventListener('input', _updatePriceVisibilityOnNameChange);
  nameInput.addEventListener('input', _updatePriceVisibilityOnNameChange);
  
  document.getElementById('edit-ingredient-modal').style.display = 'flex';

  const priceFieldIng = document.getElementById('edit-ingredient-price');
  if (priceFieldIng) {
    const scrollHandler = () => {
      setTimeout(() => {
        priceFieldIng.closest('.price-input-group')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 300);
      priceFieldIng.removeEventListener('focus', scrollHandler);
    };
    priceFieldIng.addEventListener('focus', scrollHandler);
  }

  console.log(
    `[MODAL-OPEN] openEditIngredientModal index=${index} mode=${isAddingNewIngredient ? 'ADD' : 'EDIT'}` +
    ` | recipe="${currentRecipe?.title}" | stored totalMealCost=$${(currentRecipe?.totalMealCost || 0).toFixed(2)} costPerServing=$${(currentRecipe?.costPerServing || 0).toFixed(2)}` +
    ` | servings=${currentRecipe?.servings || currentRecipe?.defaultServings || 2}`
  );
  
  // Hide hamburger menu while in edit mode
  const hamburgerBtn = document.querySelector('.settings-btn');
  if (hamburgerBtn) hamburgerBtn.style.display = 'none';
}

function updateEditIngredientCostSummary(resolvedPriceOverride, resolvedSourceOverride) {
  const sourceEl = document.getElementById('edit-ingredient-price-source');
  if (!sourceEl) return;
  const ingName = document.getElementById('edit-ingredient-name')?.value || '';
  if (isCostExcluded(ingName)) {
    sourceEl.innerHTML = '';
    return;
  }

  const formQty = parseFloat(document.getElementById('edit-ingredient-qty').value) || 0;
  const formUnit = document.getElementById('edit-ingredient-unit').value || '';
  const formPriceRaw = document.getElementById('edit-ingredient-price').value.replace(/[^0-9.]/g, '');
  const formPrice = parseFloat(formPriceRaw);
  const formPerQty = parseFloat(document.getElementById('edit-ingredient-price-per-qty').value) || 1;
  const formPriceUnit = document.getElementById('edit-ingredient-price-unit').value || 'each';
  let price, perQty, pUnit;
  if (resolvedPriceOverride) {
    price = resolvedPriceOverride.price;
    perQty = resolvedPriceOverride.per_quantity || 1;
    pUnit = resolvedPriceOverride.per_unit || 'each';
  } else if (!isNaN(formPrice) && formPrice > 0) {
    price = formPrice;
    perQty = formPerQty;
    pUnit = formPriceUnit;
  } else {
    sourceEl.innerHTML = '';
    return;
  }
  const tempIng = { quantity: formQty || 1, unit: formUnit, name: document.getElementById('edit-ingredient-name')?.value || '' };
  const tempPriceRecord = { price: price, per_quantity: perQty, per_unit: pUnit };
  const result = computeIngredientCost(tempIng, tempPriceRecord);
  let finalCost = result.cost;
  if (finalCost === null) {
    const ingQty = (tempIng.quantity != null && tempIng.quantity > 0) ? tempIng.quantity : 1;
    const ingUnit = (tempIng.unit || '').toLowerCase().trim();
    const fallback = _estimateCostSimple(ingQty, ingUnit, price, perQty, pUnit);
    if (fallback !== null && fallback >= 0) {
      finalCost = fallback;
    }
  }
  if (finalCost === null) {
    sourceEl.innerHTML = '';
  } else {
    sourceEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;"><span style="font-size:11px;color:#999;font-weight:500;">Estimated cost</span><span style="font-size:15px;color:#2D2D2D;font-weight:700;">$${finalCost.toFixed(2)}</span></div>`;
    console.log(
      `[MODAL-COST] updateEditIngredientCostSummary "${ingName}" | ingCost=$${finalCost.toFixed(2)}` +
      ` | price=$${price}/${perQty}${pUnit} | source=${resolvedSourceOverride || 'form'}`
    );
  }
}

function autoSuggestAisleOnNameChange() {
  const nameInput = document.getElementById('edit-ingredient-name');
  const aisleSelect = document.getElementById('edit-ingredient-aisle');
  
  if (!nameInput || !aisleSelect) return;
  
  const name = nameInput.value.trim();
  const currentAisle = aisleSelect.value;
  
  // Only auto-suggest if aisle is empty or was auto-suggested before
  if (!currentAisle && name) {
    const suggestedAisle = resolveAisleForItem(name);
    if (suggestedAisle) {
      aisleSelect.value = suggestedAisle;
      console.log(`🏷️ Auto-suggested aisle for "${name}": ${suggestedAisle}`);
    }
  }
}

// Close edit ingredient modal
function closeEditIngredientModal() {
  document.getElementById('edit-ingredient-modal').style.display = 'none';
  currentEditingIngredientIndex = null;
  
  // Show hamburger menu again
  const hamburgerBtn = document.querySelector('.settings-btn');
  if (hamburgerBtn) hamburgerBtn.style.display = 'flex';
}

// Save edited ingredient (or add new ingredient)
function saveEditedIngredient() {
  if (!currentRecipe) return;
  
  const name = document.getElementById('edit-ingredient-name').value.trim();
  const qtyRaw = document.getElementById('edit-ingredient-qty').value.trim();
  const unit = document.getElementById('edit-ingredient-unit').value;
  const aisle = document.getElementById('edit-ingredient-aisle').value;
  
  if (!name) {
    showCustomAlert('Please enter an ingredient name', 'warning');
    return;
  }
  
  // Parse quantity - allow fractions and empty values
  let qty = null;
  if (qtyRaw) {
    qty = parseFractionInput(qtyRaw);
  }
  
  // Calculate baseQuantity based on current servings
  const currentServings = currentRecipe.defaultServings || 2;
  const baseQty = qty !== null ? qty / currentServings : null;
  
  if (isAddingNewIngredient) {
    // Add new ingredient
    if (!currentRecipe.ingredients) currentRecipe.ingredients = [];
    const normResult = normalizeIngredientName(name);
    currentRecipe.ingredients.push({
      name: name,
      quantity: qty,
      unit: unit,
      aisle: aisle,
      baseQuantity: baseQty,
      ingredient_key: normResult.groceryName || name.toLowerCase().trim()
    });
    
    closeEditIngredientModal();
    showCustomAlert('Ingredient added!', 'success');
  } else {
    // Update existing ingredient
    if (currentEditingIngredientIndex === null) return;
    
    const normResult2 = normalizeIngredientName(name);
    currentRecipe.ingredients[currentEditingIngredientIndex] = {
      ...currentRecipe.ingredients[currentEditingIngredientIndex],
      name: name,
      quantity: qty,
      unit: unit,
      aisle: aisle,
      baseQuantity: baseQty,
      ingredient_key: normResult2.groceryName || name.toLowerCase().trim()
    };
    
    closeEditIngredientModal();
    showPlannerToast('Ingredient updated');
  }
  
  const priceVal = parseFloat(document.getElementById('edit-ingredient-price').value.replace(/[^0-9.]/g, ''));
  const pricePerQty = parseFloat(document.getElementById('edit-ingredient-price-per-qty').value) || 1;
  const priceUnit = document.getElementById('edit-ingredient-price-unit').value;
  if (!isNaN(priceVal) && priceVal > 0) {
    const normResult3 = normalizeIngredientName(name);
    const priceKey = normResult3.groceryName || name.toLowerCase().trim();
    addIngredientPrice(priceKey, priceVal, pricePerQty, priceUnit, 'user');
  }
  
  // Remember the aisle mapping for future use (integrates with grocery list aisle memory)
  if (aisle) {
    rememberAisleMapping(name, aisle);
  }
  
  // Save to localStorage if it's a custom meal
  saveIngredientChangesToMeal();
  
  if (currentRecipe) {
    updateMealCost(currentRecipe);
    saveRecipes();
    const cmIdx = customMeals.findIndex(m => m.name === currentRecipe.title);
    if (cmIdx !== -1) {
      updateMealCost(customMeals[cmIdx]);
      localStorage.setItem('customMeals', JSON.stringify(customMeals));
    }
  }
  
  // Re-render ingredients
  renderIngredients();
}

// Delete ingredient from recipe
function deleteEditingIngredient() {
  if (currentEditingIngredientIndex === null || !currentRecipe) return;
  
  const ingredientName = currentRecipe.ingredients[currentEditingIngredientIndex]?.name || 'this ingredient';
  
  const confirmed = confirm(`Delete "${ingredientName}" from this recipe?`);
  
  if (confirmed) {
    currentRecipe.ingredients.splice(currentEditingIngredientIndex, 1);
    
    updateMealCost(currentRecipe);
    saveIngredientChangesToMeal();
    saveRecipes();
    
    renderIngredients();
    
    closeEditIngredientModal();
    showCustomAlert('Ingredient deleted', 'success');
  }
}

// ===== EDIT ALL INGREDIENTS MODAL =====
function openEditIngredientsModal() {
  if (!currentRecipe || !currentRecipe.ingredients) return;
  
  const text = currentRecipe.ingredients.map(ing => {
    const qty = ing.quantity ? ing.quantity.toString() : '';
    const unit = ing.unit ? ing.unit : '';
    const name = ing.name || '';
    // Format as "500 g beef" or "2 tbsp olive oil" or just "salt"
    if (qty && unit) {
      return `${qty} ${unit} ${name}`.trim();
    } else if (qty) {
      return `${qty} ${name}`.trim();
    }
    return name;
  }).join('\n');
  
  document.getElementById('edit-all-ingredients-text').value = text;
  document.getElementById('edit-all-ingredients-modal').style.display = 'flex';
}

function closeEditAllIngredientsModal() {
  document.getElementById('edit-all-ingredients-modal').style.display = 'none';
}

function saveAllIngredients() {
  if (!currentRecipe) return;
  
  const text = document.getElementById('edit-all-ingredients-text').value;
  const lines = text.split('\n').filter(line => line.trim());
  
  const existingAisles = {};
  (currentRecipe.ingredients || []).forEach(ing => {
    if (ing.name && ing.aisle) {
      existingAisles[ing.name.toLowerCase()] = ing.aisle;
    }
  });
  
  const currentServings = currentRecipe.defaultServings || 2;
  
  currentRecipe.ingredients = lines.map(line => {
    const parsed = parseIngredientString(line.trim());
    const pQty = (parsed.isFallback && isPantryNoPieceItem(parsed.name)) ? null : parsed.quantity;
    const normResult = normalizeIngredientName(parsed.name);
    return {
      name: parsed.name,
      quantity: pQty,
      unit: parsed.unit,
      aisle: existingAisles[parsed.name.toLowerCase()] || '',
      baseQuantity: pQty ? pQty / currentServings : null,
      ingredient_key: normResult.groceryName || parsed.name.toLowerCase().trim()
    };
  });
  
  updateMealCost(currentRecipe);
  saveIngredientChangesToMeal();
  saveRecipes();
  renderIngredients();
  closeEditAllIngredientsModal();
  showPlannerToast('Ingredients updated');
}

// ===== EDIT INSTRUCTIONS MODAL =====
function openEditInstructionsModal() {
  if (!currentRecipe) return;
  
  const text = (currentRecipe.instructions || []).join('\n');
  document.getElementById('edit-instructions-text').value = text;
  document.getElementById('edit-instructions-modal').style.display = 'flex';
}

function closeEditInstructionsModal() {
  document.getElementById('edit-instructions-modal').style.display = 'none';
}

function saveInstructions() {
  if (!currentRecipe) return;
  
  const text = document.getElementById('edit-instructions-text').value;
  currentRecipe.instructions = text.split('\n').filter(line => line.trim());
  
  saveRecipeChangesToStorage();
  renderInstructions();
  closeEditInstructionsModal();
  showPlannerToast('Instructions updated');
}

function renderInstructions() {
  const instructionsEl = document.getElementById('recipe-instructions-list');
  if (!instructionsEl || !currentRecipe) return;
  
  instructionsEl.innerHTML = '';
  
  // Show/hide tap-to-edit hint based on whether there are instructions
  const instructionsTab = document.getElementById('recipe-instructions');
  const instructionsHint = instructionsTab?.querySelector('.tap-to-edit-hint');
  if (instructionsHint) {
    const hasInstructions = currentRecipe.instructions && currentRecipe.instructions.length > 0;
    instructionsHint.style.display = hasInstructions ? 'block' : 'none';
  }
  
  (currentRecipe.instructions || []).forEach((step, index) => {
    const li = document.createElement('li');
    li.className = 'recipe-instruction-item';
    const cleanStep = step.replace(/^\s*(\d+[\.\)\-:\s]+|[-•*]\s*)/, '').trim();
    li.innerHTML = `<span class="step-number">${index + 1}.</span><span class="step-text">${cleanStep}</span>`;
    li.addEventListener('click', () => makeStepInlineEditable(li, index));
    instructionsEl.appendChild(li);
  });
  
  const addRow = document.createElement('li');
  addRow.className = 'recipe-instruction-item recipe-add-row';
  addRow.innerHTML = '<span class="step-number" style="color:#F7941D;">+</span><span class="step-text" style="color:#F7941D;">Add step</span>';
  addRow.addEventListener('click', () => {
    if (!currentRecipe.instructions) currentRecipe.instructions = [];
    currentRecipe.instructions.push('');
    saveRecipeChangesToStorage();
    renderInstructions();
    const items = instructionsEl.querySelectorAll('.recipe-instruction-item:not(.recipe-add-row)');
    const lastItem = items[items.length - 1];
    if (lastItem) makeStepInlineEditable(lastItem, currentRecipe.instructions.length - 1);
  });
  instructionsEl.appendChild(addRow);
}

function makeStepInlineEditable(li, index) {
  const textSpan = li.querySelector('.step-text');
  if (!textSpan || textSpan.contentEditable === 'true') return;

  textSpan.contentEditable = 'true';
  textSpan.focus();
  setTimeout(() => {
    li.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 300);

  const range = document.createRange();
  range.selectNodeContents(textSpan);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  const save = () => {
    textSpan.contentEditable = 'false';
    const val = textSpan.textContent.trim();
    if (val) {
      currentRecipe.instructions[index] = val;
    } else {
      currentRecipe.instructions.splice(index, 1);
    }
    saveRecipeChangesToStorage();
    renderInstructions();
  };

  textSpan.addEventListener('blur', save, { once: true });
  textSpan.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); textSpan.blur(); }
    if (e.key === 'Escape') { textSpan.contentEditable = 'false'; renderInstructions(); }
  });
}

// Insert inline editable row for new instruction step
function insertInlineInstructionRow() {
  const container = document.getElementById('recipe-instructions-list');
  const addBtnWrapper = container.querySelector('.inline-add-btn-wrapper');
  if (!container || !addBtnWrapper) return;
  
  // Remove any existing inline add row
  const existingRow = container.querySelector('.inline-add-row');
  if (existingRow) existingRow.remove();
  
  // Get next step number
  const stepNum = (currentRecipe.instructions || []).length + 1;
  
  // Create inline row
  const row = document.createElement('li');
  row.className = 'inline-add-row instruction-row';
  row.innerHTML = `
    <span class="step-number">${stepNum}.</span>
    <textarea class="step-input" placeholder="Enter step instructions..." rows="2"></textarea>
  `;
  
  // Insert before the add button wrapper
  container.insertBefore(row, addBtnWrapper);
  
  // Scroll the row into view and auto-focus
  const textarea = row.querySelector('.step-input');
  
  // Use requestAnimationFrame to ensure DOM is updated before scrolling
  requestAnimationFrame(() => {
    // Focus first to trigger keyboard on mobile
    textarea.focus();
    
    // Then scroll the row into view with margin for keyboard
    setTimeout(() => {
      row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 150);
  });
  
  // Handle save or discard
  const handleSave = () => {
    const text = textarea.value.trim();
    
    if (text) {
      // Add instruction to recipe
      if (!currentRecipe.instructions) currentRecipe.instructions = [];
      currentRecipe.instructions.push(text);
      saveRecipeChangesToStorage();
      renderInstructions();
    } else {
      // Discard empty row
      row.remove();
    }
  };
  
  // Save on Enter (without shift), Escape to cancel
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSave();
    } else if (e.key === 'Escape') {
      row.remove();
    }
  });
  
  // Save on blur
  textarea.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement !== textarea) {
        handleSave();
      }
    }, 150);
  });
}

// Track which instruction is being edited
let currentEditingInstructionIndex = null;

// Open edit single instruction modal
// Track whether we're adding a new instruction
let isAddingNewInstruction = false;

function openEditSingleInstructionModal(index) {
  const modal = document.getElementById('edit-instruction-modal');
  const textarea = document.getElementById('edit-instruction-text');
  const modalTitle = modal.querySelector('h3');
  const deleteBtn = document.getElementById('delete-instruction-btn');
  
  // Check if this is "add" mode (index is null or -1)
  if (index === null || index === -1) {
    isAddingNewInstruction = true;
    currentEditingInstructionIndex = null;
    
    // Clear form for new instruction
    textarea.value = '';
    
    // Update modal title and hide delete button
    if (modalTitle) modalTitle.textContent = 'Add Step';
    if (deleteBtn) deleteBtn.style.display = 'none';
  } else {
    // Edit mode
    if (!currentRecipe || !currentRecipe.instructions[index]) return;
    
    isAddingNewInstruction = false;
    currentEditingInstructionIndex = index;
    textarea.value = currentRecipe.instructions[index];
    
    // Update modal title and show delete button
    if (modalTitle) modalTitle.textContent = 'Edit Step';
    if (deleteBtn) deleteBtn.style.display = 'block';
  }
  
  modal.style.display = 'flex';
  
  // Hide hamburger menu while in edit mode
  const hamburgerBtn = document.querySelector('.settings-btn');
  if (hamburgerBtn) hamburgerBtn.style.display = 'none';
  
  // Focus textarea for easier entry
  setTimeout(() => textarea.focus(), 100);
}

// Close edit instruction modal
function closeEditInstructionModal() {
  document.getElementById('edit-instruction-modal').style.display = 'none';
  currentEditingInstructionIndex = null;
  
  // Show hamburger menu again
  const hamburgerBtn = document.querySelector('.settings-btn');
  if (hamburgerBtn) hamburgerBtn.style.display = 'flex';
}

// Save edited instruction (or add new instruction)
function saveEditedInstruction() {
  if (!currentRecipe) return;
  
  const text = document.getElementById('edit-instruction-text').value.trim();
  
  if (!text) {
    showCustomAlert('Please enter instruction text', 'warning');
    return;
  }
  
  if (isAddingNewInstruction) {
    // Add new instruction
    if (!currentRecipe.instructions) currentRecipe.instructions = [];
    currentRecipe.instructions.push(text);
    
    closeEditInstructionModal();
    showCustomAlert('Step added!', 'success');
  } else {
    // Update existing instruction
    if (currentEditingInstructionIndex === null) return;
    
    currentRecipe.instructions[currentEditingInstructionIndex] = text;
    
    closeEditInstructionModal();
    showPlannerToast('Step updated');
  }
  
  saveRecipeChangesToStorage();
  renderInstructions();
}

// Delete instruction from recipe
function deleteEditingInstruction() {
  if (currentEditingInstructionIndex === null || !currentRecipe) return;
  
  const stepNumber = currentEditingInstructionIndex + 1;
  
  const confirmed = confirm(`Delete step ${stepNumber} from this recipe?`);
  
  if (confirmed) {
    currentRecipe.instructions.splice(currentEditingInstructionIndex, 1);
    
    saveRecipeChangesToStorage();
    renderInstructions();
    closeEditInstructionModal();
    showCustomAlert('Step deleted', 'success');
  }
}

// ===== EDIT NOTES MODAL =====
function openEditNotesModal() {
  if (!currentRecipe) return;
  
  const notes = currentRecipe.notes;
  const notesText = Array.isArray(notes) ? notes.join('\n\n') : (notes || '');
  document.getElementById('edit-notes-text').value = notesText;
  document.getElementById('edit-notes-modal').style.display = 'flex';
}

function closeEditNotesModal() {
  document.getElementById('edit-notes-modal').style.display = 'none';
}

function saveNotes() {
  if (!currentRecipe) return;
  
  const rawText = document.getElementById('edit-notes-text').value.trim();
  currentRecipe.notes = rawText ? rawText.split(/\n\s*\n/).map(n => n.trim()).filter(n => n) : '';
  
  saveRecipeChangesToStorage();
  renderNotes();
  closeEditNotesModal();
  showPlannerToast('Notes updated');
}

// Render notes with click handler
function renderNotes() {
  const notesList = document.getElementById('recipe-notes-list');
  if (!notesList || !currentRecipe) return;

  notesList.innerHTML = '';

  let notes = currentRecipe.notes;
  if (typeof notes === 'string' && notes.trim()) {
    notes = [notes];
    currentRecipe.notes = notes;
  }

  const notesTab = document.getElementById('recipe-notes');
  const notesHint = notesTab?.querySelector('.tap-to-edit-hint');

  if (Array.isArray(notes) && notes.length > 0) {
    notes.forEach((note, index) => {
      const li = document.createElement('li');
      li.className = 'recipe-instruction-item';
      li.innerHTML = `<span class="note-text">${note}</span>`;
      li.addEventListener('click', () => makeNoteInlineEditable(li, index));
      notesList.appendChild(li);
    });
    if (notesHint) notesHint.style.display = 'block';
  } else {
    if (notesHint) notesHint.style.display = 'none';
  }
}

function makeNoteInlineEditable(li, index) {
  const textSpan = li.querySelector('.note-text');
  if (!textSpan || textSpan.contentEditable === 'true') return;

  textSpan.contentEditable = 'true';
  textSpan.style.outline = 'none';
  textSpan.focus();
  setTimeout(() => { li.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 300);

  const range = document.createRange();
  range.selectNodeContents(textSpan);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  const save = () => {
    textSpan.contentEditable = 'false';
    const val = textSpan.textContent.trim();
    if (val) {
      currentRecipe.notes[index] = val;
    } else {
      currentRecipe.notes.splice(index, 1);
    }
    saveRecipeChangesToStorage();
    renderNotes();
  };

  textSpan.addEventListener('blur', save, { once: true });
  textSpan.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { textSpan.contentEditable = 'false'; renderNotes(); }
  });
}

function addNewNote() {
  if (!currentRecipe) return;
  if (!Array.isArray(currentRecipe.notes)) currentRecipe.notes = [];
  currentRecipe.notes.push('');
  saveRecipeChangesToStorage();
  renderNotes();
  const notesList = document.getElementById('recipe-notes-list');
  const items = notesList.querySelectorAll('.recipe-instruction-item');
  const lastItem = items[items.length - 1];
  if (lastItem) makeNoteInlineEditable(lastItem, currentRecipe.notes.length - 1);
}

function openEditSingleNoteModal() {
  addNewNote();
}

// Close edit note modal
function closeEditNoteModal() {
  document.getElementById('edit-single-note-modal').style.display = 'none';
}

// Save edited note
function saveEditedNote() {
  if (!currentRecipe) return;
  
  const rawText = document.getElementById('edit-single-note-text').value.trim();
  currentRecipe.notes = rawText ? rawText.split(/\n\s*\n/).map(n => n.trim()).filter(n => n) : '';
  
  saveRecipeChangesToStorage();
  renderNotes();
  closeEditNoteModal();
  showPlannerToast('Notes updated');
}

// Save recipe changes (instructions/notes) to storage
function saveRecipeChangesToStorage() {
  if (!currentRecipe) return;
  
  // Update the recipe in the global recipes array
  const recipeIndex = recipes.findIndex(r => r.id === currentRecipe.id);
  if (recipeIndex !== -1) {
    recipes[recipeIndex].instructions = currentRecipe.instructions;
    recipes[recipeIndex].notes = currentRecipe.notes;
    recipes[recipeIndex].ingredients = currentRecipe.ingredients;
  }
  
  // Save the entire recipes array
  saveRecipes();
  
  // Also update custom meals if this is a custom meal
  const customMealIndex = customMeals.findIndex(m => m.id === currentRecipe.id || m.name === currentRecipe.title);
  if (customMealIndex !== -1) {
    customMeals[customMealIndex].instructions = Array.isArray(currentRecipe.instructions) ? [...currentRecipe.instructions] : currentRecipe.instructions;
    customMeals[customMealIndex].notes = Array.isArray(currentRecipe.notes) ? [...currentRecipe.notes] : currentRecipe.notes;
    customMeals[customMealIndex].ingredients = currentRecipe.ingredients.map(ing => ({
      name: ing.name,
      quantity: ing.quantity,
      unit: ing.unit || '',
      aisle: ing.aisle || '',
      baseQuantity: ing.baseQuantity,
      ingredient_key: ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim())
    }));
    localStorage.setItem('customMeals', JSON.stringify(customMeals));
  }
}

// Save ingredient changes to the meal in localStorage
function saveIngredientChangesToMeal() {
  if (!currentRecipe) return;
  
  // Update the recipe in the global recipes array
  const recipeIndex = recipes.findIndex(r => r.id === currentRecipe.id);
  if (recipeIndex !== -1) {
    recipes[recipeIndex].ingredients = currentRecipe.ingredients;
  }
  
  // Save the entire recipes array
  saveRecipes();
  
  // Also update custom meals if this is a custom meal
  const customMealIndex = customMeals.findIndex(m => m.id === currentRecipe.id || m.name === currentRecipe.title);
  if (customMealIndex !== -1) {
    customMeals[customMealIndex].ingredients = currentRecipe.ingredients.map(ing => ({
      name: ing.name,
      quantity: ing.quantity,
      unit: ing.unit || '',
      aisle: ing.aisle || '',
      baseQuantity: ing.baseQuantity,
      ingredient_key: ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim())
    }));
    customMeals[customMealIndex].servings = currentRecipe.defaultServings || currentRecipe.servings || 2;
    customMeals[customMealIndex].defaultServings = currentRecipe.defaultServings || currentRecipe.servings || 2;
    updateMealCost(customMeals[customMealIndex]);
    localStorage.setItem('customMeals', JSON.stringify(customMeals));
  }
}

// ===== TAB FUNCTIONALITY =====
function getTabScrollElement(tabName) {
  const tabContent = document.getElementById(`recipe-${tabName}`);
  if (!tabContent) return null;
  // Find the scrollable element inside the tab (ul or notes content)
  return tabContent.querySelector('ul') || tabContent.querySelector('#recipe-notes-content') || tabContent;
}

function switchRecipeTab(tabName) {
  // Save current tab's scroll position before switching
  const currentScrollEl = getTabScrollElement(currentRecipeTab);
  if (currentScrollEl) {
    tabScrollPositions[currentRecipeTab] = currentScrollEl.scrollTop;
  }
  
  currentRecipeTab = tabName;
  
  // Hide all tab content
  const tabContents = document.querySelectorAll('.recipe-tab-content');
  tabContents.forEach(content => {
    content.style.display = 'none';
  });
  
  // Show selected tab content
  const activeContent = document.getElementById(`recipe-${tabName}`);
  if (activeContent) {
    activeContent.style.display = 'block';
    // Restore this tab's saved scroll position
    setTimeout(() => {
      const scrollEl = getTabScrollElement(tabName);
      if (scrollEl) {
        scrollEl.scrollTop = tabScrollPositions[tabName] || 0;
      }
    }, 0);
  }
  
  // Update tab button states
  const tabButtons = document.querySelectorAll('.recipe-tab-btn');
  tabButtons.forEach(btn => {
    btn.classList.remove('active');
    if (btn.dataset.tab === tabName) {
      btn.classList.add('active');
    }
  });
  
  // Handle nutrition tab - load cached data if available
  if (tabName === 'nutrition') {
    const cacheLoaded = loadCachedNutrition();
    if (!cacheLoaded) {
      const caloriesEl = document.getElementById('nutrition-calories-value');
      const unmatchedEl = document.getElementById('nutrition-unmatched');
      const calculateBtn = document.getElementById('calculate-nutrition-btn');
      const disclaimer = document.querySelector('.nutrition-disclaimer');
      
      if (caloriesEl) caloriesEl.textContent = '—';
      if (unmatchedEl) unmatchedEl.style.display = 'none';
      if (calculateBtn) calculateBtn.textContent = 'Calculate Nutrition';
      if (disclaimer) disclaimer.textContent = 'Nutrition values are estimates and may vary depending on ingredient brands, preparation methods, and data sources.';
    }
  }
}

// ===== RECIPE LOADING =====
function loadRecipeIntoView(recipeId, highlightIngredient) {
  const recipe = getRecipeById(recipeId);
  if (!recipe) {
    console.error('Recipe not found:', recipeId);
    return false;
  }
  
  currentRecipe = recipe;
  currentRecipeServings = recipe.defaultServings;
  currentRecipe.servings = recipe.defaultServings;
  
  updateMealCost(currentRecipe);
  saveRecipes();
  
  // Reset scroll positions for all tabs when loading a new recipe
  tabScrollPositions = { ingredients: 0, instructions: 0, notes: 0, nutrition: 0 };
  
  // Fully reset nutrition UI for new recipe (prevents cross-meal contamination)
  const nutritionCaloriesEl = document.getElementById('nutrition-calories-value');
  const nutritionUnmatchedEl = document.getElementById('nutrition-unmatched');
  const nutritionCalculateBtn = document.getElementById('calculate-nutrition-btn');
  const nutritionMacrosEl = document.getElementById('nutrition-macros');
  const oldBreakdown = document.getElementById('nutrition-breakdown-container');
  if (oldBreakdown) oldBreakdown.remove();
  
  if (nutritionCaloriesEl) nutritionCaloriesEl.textContent = '—';
  if (nutritionUnmatchedEl) nutritionUnmatchedEl.style.display = 'none';
  if (nutritionMacrosEl) nutritionMacrosEl.style.display = 'none';
  if (nutritionCalculateBtn) nutritionCalculateBtn.textContent = 'Calculate Nutrition';
  nutritionDisplayMode = 'serving';
  const perServingBtn = document.getElementById('nutrition-mode-per-serving');
  const wholeBtn = document.getElementById('nutrition-mode-whole');
  if (perServingBtn) perServingBtn.classList.add('active');
  if (wholeBtn) wholeBtn.classList.remove('active');
  
  // Load title
  const titleEl = document.getElementById('recipe-title');
  if (titleEl) titleEl.textContent = recipe.title;
  
  // Load image
  const imageEl = document.getElementById('recipe-image');
  if (imageEl) {
    if (recipe.image) {
      imageEl.src = recipe.image;
      imageEl.style.display = 'block';
    } else {
      imageEl.style.display = 'none';
    }
  }
  
  // Load cooking time
  const timeEl = document.getElementById('recipe-cooking-time');
  if (timeEl) timeEl.textContent = recipe.cookingTime ? recipe.cookingTime + ' mins' : '—';
  
  // Load servings display
  const servingsDisplayEl = document.getElementById('recipe-servings-display');
  if (servingsDisplayEl) {
    const servings = recipe.defaultServings || 2;
    servingsDisplayEl.textContent = servings + (servings === 1 ? ' serving' : ' servings');
  }
  
  // Load ingredients
  renderIngredients();
  
  // Load instructions with click handlers
  renderInstructions();
  
  // Load notes with click handler
  renderNotes();
  
  // Update save button state
  updateSaveButtonState(recipe.saved);
  
  // Navigate to recipe section first
  navigateToSection('recipe-detail-section');
  
  // Show ingredients tab by default with slight delay to ensure DOM is ready
  requestAnimationFrame(() => {
    switchRecipeTab('ingredients');
    
    if (highlightIngredient) {
      setTimeout(() => {
        highlightIngredientInRecipe(highlightIngredient);
      }, 400);
    }
  });
  
  return true;
}

// Open recipe from meal card click
function openRecipeFromMeal(mealName, isCustom, mealIndex, highlightIngredient) {
  trackMealUsed(mealName);
  let recipe = recipes.find(r => r.title === mealName);
  
  if (recipe && isCustom && customMeals[mealIndex]) {
    const customMeal = customMeals[mealIndex];
    if (Array.isArray(customMeal.ingredients) && customMeal.ingredients.length > 0) {
      const customIngNames = customMeal.ingredients.map(ing =>
        (typeof ing === 'string' ? ing : (ing.name || '')).toLowerCase().trim()
      ).filter(n => n);
      const recipeIngNames = (recipe.ingredients || []).map(ing =>
        (ing.name || '').toLowerCase().trim()
      ).filter(n => n);
      const hasOverlap = customIngNames.some(n => recipeIngNames.includes(n));
      if (!hasOverlap && customIngNames.length > 0 && recipeIngNames.length > 0) {
        const staleIndex = recipes.findIndex(r => r.title === mealName);
        if (staleIndex !== -1) {
          recipes.splice(staleIndex, 1);
          saveRecipes();
        }
        recipe = null;
      }
    }
  }
  
  if (!recipe) {
    // Create a basic recipe from meal data
    let ingredients = [];
    let instructions = [];
    let servings = 2;
    let cookingTime = null;
    let notes = '';
    
    if (isCustom && customMeals[mealIndex]) {
      const customMeal = customMeals[mealIndex];
      
      // Get servings and cooking time from custom meal
      servings = customMeal.servings || 2;
      cookingTime = customMeal.cookingTime != null ? customMeal.cookingTime : null;
      notes = customMeal.notes || '';
      
      if (Array.isArray(customMeal.ingredients)) {
        ingredients = customMeal.ingredients.map(ing => {
          if (typeof ing === 'string') {
            const parsed = parseIngredientString(ing);
            const pQty = (parsed.isFallback && isPantryNoPieceItem(parsed.name)) ? null : parsed.quantity;
            return createIngredient(parsed.name, pQty, parsed.unit, pQty ? pQty / servings : null);
          }
          const ingQty = ing.quantity !== null && ing.quantity !== undefined ? ing.quantity : (isPantryNoPieceItem(ing.name || ing) ? null : 1);
          const existingBaseQty = ing.baseQuantity !== undefined ? ing.baseQuantity : (ingQty ? ingQty / servings : null);
          const created = createIngredient(ing.name || ing, ingQty, ing.unit || '', existingBaseQty);
          if (ing.ingredient_key) created.ingredient_key = ing.ingredient_key;
          if (ing.aisle) created.aisle = ing.aisle;
          return created;
        });
      }
      // Parse instructions - handle both string and array formats
      if (customMeal.instructions) {
        if (Array.isArray(customMeal.instructions)) {
          instructions = customMeal.instructions.filter(s => s && s.trim());
        } else if (typeof customMeal.instructions === 'string') {
          instructions = customMeal.instructions
            .split(/\n|(?=\d+\.)/)
            .map(s => s.replace(/^\d+\.\s*/, '').trim())
            .filter(s => s.length > 0);
        }
      }
    } else if (presetMeals[mealName]) {
      // For preset meals, default servings is 2, so baseQuantity = 1 / 2 = 0.5 per serving
      ingredients = presetMeals[mealName].map(ing => createIngredient(ing, 1, 'unit', 1 / servings));
    }
    
    recipe = addRecipe({
      title: mealName,
      defaultServings: servings,
      cookingTime: cookingTime,
      ingredients: ingredients,
      instructions: instructions,
      notes: notes
    });
  } else if (isCustom && customMeals[mealIndex]) {
    // Recipe already exists — recipe is the authoritative source of truth.
    // Do NOT sync ingredients or servings from customMeal to recipe,
    // as customMeal data may be stale/corrupted.
    // The recipe→customMeal back-sync below ensures they stay in sync.
  }
  
  loadRecipeIntoView(recipe.id, highlightIngredient);

  // After loading recipe, sync recipe data back to customMeal to ensure card and recipe
  // detail always display the same cost (prevents stale/corrupted localStorage mismatch)
  if (isCustom && customMeals[mealIndex] && currentRecipe) {
    const cm = customMeals[mealIndex];
    const recipeServings = currentRecipe.servings || currentRecipe.defaultServings || 2;
    cm.servings = recipeServings;
    cm.defaultServings = recipeServings;
    cm.ingredients = currentRecipe.ingredients.map(ing => ({
      name: ing.name,
      quantity: ing.quantity,
      unit: ing.unit || '',
      aisle: ing.aisle || '',
      baseQuantity: ing.baseQuantity,
      ingredient_key: ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim())
    }));
    updateMealCost(cm);
    localStorage.setItem('customMeals', JSON.stringify(customMeals));
  }
}

// Get all saved/favourite recipes
function getSavedRecipes() {
  return recipes.filter(r => r.saved);
}

// Export functions to window for onclick access
window.loadRecipeIntoView = loadRecipeIntoView;
window.openRecipeFromMeal = openRecipeFromMeal;
window.toggleRecipeSaved = toggleRecipeSaved;
window.switchRecipeTab = switchRecipeTab;

// Store the last generation parameters for reroll functionality
let lastGenerationType = null;
let lastGeneratedMeals = [];
let lastGenerationTitle = '';
let lastPlanUsedSmartPlanner = false; // Track if the last meal plan was generated with Smart Planner
let skippedOriginalMeals = {}; // Track original values before skipping for restore

// ===== PRESET DATA =====
const presetMeals = {};

const preloadedQuickMeals = [];

function getTestMealDefs() {
  return [
    { id: 'test-meal-1', title: 'Lemon Garlic Chicken', cookingTime: 2, defaultServings: 2, costPerServing: 2.00, totalMealCost: 4.00, ingredients: [{name:'chicken breast',quantity:2,unit:'pieces',baseQuantity:1},{name:'olive oil',quantity:1,unit:'tbsp',baseQuantity:0.5},{name:'garlic',quantity:2,unit:'cloves',baseQuantity:1},{name:'lemon juice',quantity:1,unit:'tbsp',baseQuantity:0.5}], instructions: ['Season chicken','Pan fry 7 min each side','Serve with lemon'] },
    { id: 'test-meal-2', title: 'Pesto Pasta', cookingTime: 5, defaultServings: 4, costPerServing: 3.50, totalMealCost: 14.00, ingredients: [{name:'pasta',quantity:400,unit:'g',baseQuantity:100},{name:'tomato sauce',quantity:200,unit:'ml',baseQuantity:50},{name:'parmesan cheese',quantity:50,unit:'g',baseQuantity:12.5},{name:'basil',quantity:4,unit:'leaves',baseQuantity:1}], instructions: ['Boil pasta','Heat sauce','Combine and top with cheese'] },
    { id: 'test-meal-3', title: 'Honey Soy Salmon', cookingTime: 8, defaultServings: 2, costPerServing: 5.00, totalMealCost: 10.00, ingredients: [{name:'salmon fillet',quantity:2,unit:'pieces',baseQuantity:1},{name:'soy sauce',quantity:2,unit:'tbsp',baseQuantity:1},{name:'honey',quantity:1,unit:'tbsp',baseQuantity:0.5},{name:'rice',quantity:200,unit:'g',baseQuantity:100},{name:'broccoli',quantity:150,unit:'g',baseQuantity:75}], instructions: ['Marinate salmon','Cook rice','Bake salmon 20 min','Steam broccoli'] },
    { id: 'test-meal-4', title: 'Mushroom Risotto', cookingTime: 10, defaultServings: 2, costPerServing: 3.50, totalMealCost: 7.00, ingredients: [{name:'arborio rice',quantity:200,unit:'g',baseQuantity:100},{name:'mushrooms',quantity:200,unit:'g',baseQuantity:100},{name:'onion',quantity:1,unit:'pieces',baseQuantity:0.5},{name:'parmesan cheese',quantity:40,unit:'g',baseQuantity:20},{name:'butter',quantity:1,unit:'tbsp',baseQuantity:0.5}], instructions: ['Sauté onion and mushrooms','Toast rice','Add stock gradually','Stir in parmesan and butter'] },
    { id: 'test-meal-5', title: 'Beef Tacos', cookingTime: 12, defaultServings: 3, costPerServing: 7.00, totalMealCost: 21.00, ingredients: [{name:'ground beef',quantity:500,unit:'g',baseQuantity:166.7},{name:'taco shells',quantity:6,unit:'pieces',baseQuantity:2},{name:'lettuce',quantity:100,unit:'g',baseQuantity:33.3},{name:'cheddar cheese',quantity:80,unit:'g',baseQuantity:26.7},{name:'salsa',quantity:100,unit:'ml',baseQuantity:33.3}], instructions: ['Brown beef','Season with spices','Fill shells','Top with fixings'] },
    { id: 'test-meal-6', title: 'Chicken Curry', cookingTime: 18, defaultServings: 4, costPerServing: 9.50, totalMealCost: 38.00, ingredients: [{name:'chicken thighs',quantity:4,unit:'pieces',baseQuantity:1},{name:'coconut milk',quantity:400,unit:'ml',baseQuantity:100},{name:'curry paste',quantity:2,unit:'tbsp',baseQuantity:0.5},{name:'potatoes',quantity:300,unit:'g',baseQuantity:75},{name:'onion',quantity:1,unit:'pieces',baseQuantity:0.25}], instructions: ['Sear chicken','Sauté onion and paste','Add coconut milk and potatoes','Simmer 30 min'] },
    { id: 'test-meal-7', title: 'Lamb Chops with Veggies', cookingTime: 20, defaultServings: 2, costPerServing: 8.00, totalMealCost: 16.00, ingredients: [{name:'lamb chops',quantity:4,unit:'pieces',baseQuantity:2},{name:'rosemary',quantity:2,unit:'sprigs',baseQuantity:1},{name:'garlic',quantity:3,unit:'cloves',baseQuantity:1.5},{name:'sweet potato',quantity:300,unit:'g',baseQuantity:150},{name:'green beans',quantity:150,unit:'g',baseQuantity:75}], instructions: ['Season lamb with rosemary and garlic','Roast sweet potato','Pan sear lamb 4 min each side','Steam green beans'] },
    { id: 'test-meal-8', title: 'Garlic Prawn Linguine', cookingTime: 22, defaultServings: 2, costPerServing: 12.00, totalMealCost: 24.00, ingredients: [{name:'shrimp',quantity:300,unit:'g',baseQuantity:150},{name:'linguine',quantity:200,unit:'g',baseQuantity:100},{name:'white wine',quantity:60,unit:'ml',baseQuantity:30},{name:'garlic',quantity:3,unit:'cloves',baseQuantity:1.5},{name:'chili flakes',quantity:0.5,unit:'tsp',baseQuantity:0.25},{name:'parsley',quantity:2,unit:'tbsp',baseQuantity:1}], instructions: ['Cook pasta','Sauté garlic and chili','Add shrimp and wine','Toss with pasta'] },
    { id: 'test-meal-9', title: 'Three Bean Chilli', cookingTime: 25, defaultServings: 6, costPerServing: 15.00, totalMealCost: 90.00, ingredients: [{name:'mixed beans',quantity:400,unit:'g',baseQuantity:66.7},{name:'diced tomatoes',quantity:400,unit:'g',baseQuantity:66.7},{name:'onion',quantity:1,unit:'pieces',baseQuantity:0.17},{name:'cumin',quantity:1,unit:'tsp',baseQuantity:0.17},{name:'chili powder',quantity:1,unit:'tsp',baseQuantity:0.17},{name:'bell pepper',quantity:2,unit:'pieces',baseQuantity:0.33}], instructions: ['Sauté onion and peppers','Add spices','Add beans and tomatoes','Simmer 25 min'] },
    { id: 'test-meal-10', title: 'Tofu Stir Fry', cookingTime: 30, defaultServings: 2, costPerServing: 6.50, totalMealCost: 13.00, ingredients: [{name:'tofu',quantity:200,unit:'g',baseQuantity:100},{name:'soy sauce',quantity:2,unit:'tbsp',baseQuantity:1},{name:'sesame oil',quantity:1,unit:'tbsp',baseQuantity:0.5},{name:'mixed vegetables',quantity:300,unit:'g',baseQuantity:150},{name:'ginger',quantity:1,unit:'tsp',baseQuantity:0.5}], instructions: ['Press and cube tofu','Stir fry vegetables','Add tofu and sauce','Serve over rice'] },
  ];
}

function seedTestMeals() {
  const defs = getTestMealDefs();
  const oldTestNames = ['Test 1','Test 2','Test 3','Test 4','Test 5','Test 6','Test 7','Test 8','Test 9','Test 10','Scrambled Eggs on Toast','PB Banana Toast'];
  let added = 0;

  customMeals = customMeals.filter(cm => {
    if (oldTestNames.includes(cm.name) && !defs.some(d => d.title === cm.name)) {
      return false;
    }
    return true;
  });

  defs.forEach(def => {
    const existingRecipe = recipes.find(r => r.id === def.id);
    if (!existingRecipe) {
      recipes.push(createRecipe({ ...def, saved: true }));
      added++;
    } else {
      existingRecipe.title = def.title;
      existingRecipe.cookingTime = def.cookingTime;
      existingRecipe.costPerServing = def.costPerServing || 0;
      existingRecipe.totalMealCost = def.totalMealCost || 0;
    }
    const existingCM = customMeals.find(cm => cm.id === def.id);
    if (existingCM) {
      existingCM.name = def.title;
      existingCM.cookingTime = def.cookingTime;
      existingCM.costPerServing = def.costPerServing || 0;
      existingCM.totalMealCost = def.totalMealCost || 0;
    }
    if (!customMeals.some(cm => cm.id === def.id)) {
      customMeals.push({
        id: def.id,
        name: def.title,
        ingredients: def.ingredients.map(ing => ({ ...ing, aisle: '', ingredient_key: ing.name.toLowerCase().trim() })),
        servings: def.defaultServings,
        defaultServings: def.defaultServings,
        cookingTime: def.cookingTime,
        instructions: def.instructions,
        notes: [],
        totalMealCost: def.totalMealCost || 0,
        costPerServing: def.costPerServing || 0,
        dateAdded: Date.now(),
        favorite: false
      });
      added++;
    }
  });
  saveRecipes();
  try { localStorage.setItem('customMeals', JSON.stringify(customMeals)); } catch(e) {}
  if (added > 0) {
    console.log('🧪 Seeded test meals, added ' + added + ' entries');
  }
}



const colorThemes = {
  pink: {
    primary: '#F7941D',
    secondary: '#F7941D',
    accent: '#666666',
    light: '#E0E0E0',
    background: '#F8F8F8',
    shadow: 'rgba(0, 0, 0, 0.2)'
  },
  blue: {
    primary: '#6B9DC2',
    secondary: '#A4C8E1',
    accent: '#4A7BA7',
    light: '#D6E8F5',
    background: '#F0F8FF',
    shadow: 'rgba(107, 157, 194, 0.2)'
  },
  green: {
    primary: '#7FB069',
    secondary: '#A8D5A8',
    accent: '#5A8A4A',
    light: '#D4EFCD',
    background: '#F0FFF0',
    shadow: 'rgba(127, 176, 105, 0.2)'
  },
  yellow: {
    primary: '#F2C85B',
    secondary: '#F9E79F',
    accent: '#D4A53A',
    light: '#FFF4D6',
    background: '#FFFFFE',
    shadow: 'rgba(242, 200, 91, 0.2)'
  }
};

// ===== HELPER FUNCTIONS =====

// Week start day preference (0 = Monday, 1 = Tuesday, ..., 6 = Sunday)
const BASE_DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FULL_DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function getWeekStartDay() {
  const saved = localStorage.getItem('weekStartDay');
  return saved !== null ? parseInt(saved, 10) : 0; // Default: Monday
}

function setWeekStartDay(dayIndex) {
  localStorage.setItem('weekStartDay', dayIndex.toString());
  // Refresh planner display
  if (lastGeneratedMeals && lastGeneratedMeals.length > 0) {
    displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
  } else {
    renderEmptyMealSlots();
  }
  // Update custom planner day labels if visible
  updateCustomPlannerDayLabels();
  // Update dropdown display
  updateWeekStartDropdown();
}
window.setWeekStartDay = setWeekStartDay;

function getOrderedDayNames() {
  const startIndex = getWeekStartDay();
  const ordered = [];
  for (let i = 0; i < 7; i++) {
    ordered.push(BASE_DAY_NAMES[(startIndex + i) % 7]);
  }
  return ordered;
}

function getDayName(index) {
  const orderedDays = getOrderedDayNames();
  return orderedDays[index] || `Day ${index + 1}`;
}

function getFullDayName(index) {
  const startIndex = getWeekStartDay();
  const ordered = [];
  for (let i = 0; i < 7; i++) {
    ordered.push(FULL_DAY_NAMES[(startIndex + i) % 7]);
  }
  return ordered[index] || `Day ${index + 1}`;
}

function updateCustomPlannerDayLabels() {
  const daySlots = document.querySelectorAll('.custom-day-slot .day-label');
  const orderedDays = getOrderedDayNames();
  daySlots.forEach((label, index) => {
    if (orderedDays[index]) {
      label.textContent = orderedDays[index];
    }
  });
}

function updateWeekStartDropdown() {
  const dropdown = document.getElementById('week-start-select');
  if (dropdown) {
    dropdown.value = getWeekStartDay().toString();
  }
}

function initWeekStartDropdown() {
  updateWeekStartDropdown();
  updateCustomPlannerDayLabels();
}

// ===== ADD MEAL FORM TOGGLE =====
window.toggleAddMealForm = function(e) {
  console.log('🔍 toggleAddMealForm called!');
  const formContainer = document.getElementById('add-meal-form-container');
  const toggleBtn = document.getElementById('add-meal-toggle-btn');
  console.log('📋 Form container found:', !!formContainer);
  if (formContainer) {
    if (formContainer.classList.contains('form-hidden')) {
      // Opening the form - add active state to button
      formContainer.classList.remove('form-hidden');
      formContainer.classList.add('form-visible');
      if (toggleBtn) toggleBtn.classList.add('is-active');
      // Restore draft if available
      restoreMealDraft();
      console.log('✅ Form opened');
    } else {
      // Closing the form - remove active state from button
      formContainer.classList.add('form-hidden');
      formContainer.classList.remove('form-visible');
      if (toggleBtn) toggleBtn.classList.remove('is-active');
      console.log('✅ Form closed');
    }
  }
  // Remove focus from button to clear browser highlight
  if (toggleBtn) {
    toggleBtn.blur();
  }
  return false;
};

// Draft preservation for add meal form
function saveMealDraft() {
  const nameInput = document.getElementById('meal-name-input');
  const notesInput = document.getElementById('meal-notes-input');
  const servingsSelect = document.getElementById('meal-servings-select');
  const cookTimeSelect = document.getElementById('meal-cooktime-select');
  
  const draft = {
    name: nameInput ? nameInput.value : '',
    ingredientChips: [...mealIngredientChips],
    instructionSteps: [...mealInstructionSteps],
    notes: notesInput ? notesInput.value : '',
    servings: servingsSelect ? servingsSelect.value : '2',
    cookTime: cookTimeSelect ? cookTimeSelect.value : ''
  };
  
  if (draft.name || draft.ingredientChips.length || draft.instructionSteps.length || draft.notes) {
    localStorage.setItem('mealFormDraft', JSON.stringify(draft));
  }
}

function restoreMealDraft() {
  try {
    const draftStr = localStorage.getItem('mealFormDraft');
    if (draftStr) {
      const draft = JSON.parse(draftStr);
      const nameInput = document.getElementById('meal-name-input');
      
      if (nameInput && draft.name) nameInput.value = draft.name;
      if (draft.ingredientChips && draft.ingredientChips.length) {
        mealIngredientChips = draft.ingredientChips;
        renderIngredientChips();
      } else if (draft.ingredients) {
        mealIngredientChips = draft.ingredients.split(/[,\n]+/).map(s => s.trim()).filter(s => s);
        renderIngredientChips();
      }
      if (draft.instructionSteps && draft.instructionSteps.length) {
        mealInstructionSteps = draft.instructionSteps;
        renderInstructionSteps();
      } else if (draft.instructions && typeof draft.instructions === 'string' && draft.instructions.trim()) {
        mealInstructionSteps = draft.instructions.split(/\n+/).map(s => s.trim()).filter(s => s);
        renderInstructionSteps();
      }
      const notesInput = document.getElementById('meal-notes-input');
      if (notesInput && draft.notes) {
        notesInput.value = draft.notes;
        autoResizeNotesTextarea();
      }
      const sSelect = document.getElementById('meal-servings-select');
      const sValue = document.getElementById('meal-servings-value');
      if (sSelect && draft.servings) { sSelect.value = draft.servings; if (sValue) sValue.textContent = draft.servings; }
      const ctSelect = document.getElementById('meal-cooktime-select');
      const ctValue = document.getElementById('meal-cooktime-value');
      if (ctSelect && draft.cookTime) { ctSelect.value = draft.cookTime; if (ctValue) updateCookTimeValue(ctSelect); }
    }
  } catch (e) {
    console.log('Could not restore meal draft');
  }
}

function clearMealDraft() {
  localStorage.removeItem('mealFormDraft');
}

let mealIngredientChips = [];

function addIngredientChip() {
  const input = document.getElementById('meal-ingredients-input');
  if (!input) return;
  const raw = input.value.trim();
  if (!raw) return;
  const items = raw.split(/[,\n]+/).map(s => s.trim()).filter(s => s);
  items.forEach(item => {
    if (!mealIngredientChips.includes(item)) {
      mealIngredientChips.push(item);
    }
  });
  input.value = '';
  renderIngredientChips();
  saveMealDraft();
  updateAddMealSaveState();
}

function removeIngredientChip(index) {
  const container = document.getElementById('ingredient-chips');
  if (!container) return;
  const chip = container.children[index];
  if (chip) {
    chip.classList.add('removing');
    setTimeout(() => {
      mealIngredientChips.splice(index, 1);
      renderIngredientChips();
      saveMealDraft();
      updateAddMealSaveState();
    }, 200);
  }
}

function getChipPriceInfo(chipText) {
  const parsed = parseIngredientString(chipText);
  const normalized = normalizeIngredientName(parsed.name);
  const key = normalized.groceryName || parsed.name.toLowerCase().trim();
  const nk = normalizeKey(key);
  const userPrice = ingredientPrices[nk];
  if (userPrice) return { price: userPrice.price, per_quantity: userPrice.per_quantity || 1, per_unit: userPrice.per_unit || 'kg', source: 'user', key: key };
  const defaultPrice = getDefaultIngredientPrice(nk);
  if (defaultPrice) return { price: defaultPrice.price, per_quantity: defaultPrice.per_quantity || 1, per_unit: defaultPrice.per_unit || 'kg', source: defaultPrice.source || 'default', key: key };
  return { price: '', per_quantity: 1, per_unit: 'kg', source: 'none', key: key };
}

function renderIngredientChips() {
  const container = document.getElementById('ingredient-chips');
  if (!container) return;
  container.innerHTML = mealIngredientChips.map((name, i) => {
    return `<div class="ingredient-item">
      <div style="display: flex; align-items: center; width: 100%;">
        <input type="text" class="ingredient-edit" value="${name.replace(/"/g, '&quot;')}" onblur="updateIngredientChip(${i}, this.value)" aria-label="Ingredient ${i + 1}">
        <button type="button" class="chip-remove" onclick="removeIngredientChip(${i})" aria-label="Remove ${name}">×</button>
      </div>
    </div>`;
  }).join('');
}

function saveChipPrice(index, priceStr, perQtyStr, unit) {
  const price = parseFloat(priceStr);
  if (isNaN(price) || price <= 0) return;
  const perQty = parseFloat(perQtyStr) || 1;
  const chipText = mealIngredientChips[index];
  if (!chipText) return;
  const parsed = parseIngredientString(chipText);
  const normalized = normalizeIngredientName(parsed.name);
  const key = normalized.groceryName || parsed.name.toLowerCase().trim();
  addIngredientPrice(key, price, perQty, unit, 'user');
  renderIngredientChips();
}
window.saveChipPrice = saveChipPrice;

function updateIngredientChip(index, newValue) {
  const trimmed = newValue.trim();
  if (trimmed && trimmed !== mealIngredientChips[index]) {
    mealIngredientChips[index] = trimmed;
    saveMealDraft();
    renderIngredientChips();
  } else if (!trimmed) {
    mealIngredientChips.splice(index, 1);
    renderIngredientChips();
    saveMealDraft();
  }
}

function getIngredientChips() {
  return [...mealIngredientChips];
}

function clearIngredientChips() {
  mealIngredientChips = [];
  renderIngredientChips();
}

let mealInstructionSteps = [];

function addInstructionStep() {
  const input = document.getElementById('meal-instruction-input');
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  mealInstructionSteps.push(text);
  input.value = '';
  renderInstructionSteps();
  saveMealDraft();
}

function removeInstructionStep(index) {
  const container = document.getElementById('instruction-steps');
  if (!container) return;
  const item = container.children[index];
  if (item) {
    item.classList.add('removing');
    setTimeout(() => {
      mealInstructionSteps.splice(index, 1);
      renderInstructionSteps();
      saveMealDraft();
    }, 200);
  }
}

function renderInstructionSteps() {
  const container = document.getElementById('instruction-steps');
  if (!container) return;
  container.innerHTML = mealInstructionSteps.map((step, i) =>
    `<div class="instruction-item">
      <span class="step-number">${i + 1}.</span>
      <textarea class="step-edit" rows="1" onblur="updateInstructionStep(${i}, this.value)" oninput="autoResizeStepTextarea(this)" aria-label="Step ${i + 1}">${step.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
      <button type="button" class="step-remove" onclick="removeInstructionStep(${i})" aria-label="Remove step ${i + 1}">×</button>
    </div>`
  ).join('');
  container.querySelectorAll('.step-edit').forEach(ta => autoResizeStepTextarea(ta));
}

function autoResizeStepTextarea(el) {
  el.style.height = 'auto';
  const h = el.scrollHeight;
  if (h > 0) {
    el.style.height = h + 'px';
  }
}

window.autoResizeStepTextarea = autoResizeStepTextarea;

function autoResizeNotesTextarea() {
  const el = document.getElementById('meal-notes-input');
  if (!el) return;
  el.style.height = 'auto';
  const h = el.scrollHeight;
  if (h > 0) {
    el.style.height = h + 'px';
  }
}
window.autoResizeNotesTextarea = autoResizeNotesTextarea;

function updateInstructionStep(index, newValue) {
  const trimmed = newValue.trim();
  if (trimmed && trimmed !== mealInstructionSteps[index]) {
    mealInstructionSteps[index] = trimmed;
    saveMealDraft();
  } else if (!trimmed) {
    mealInstructionSteps.splice(index, 1);
    renderInstructionSteps();
    saveMealDraft();
  }
}

function getInstructionSteps() {
  return [...mealInstructionSteps];
}

function clearInstructionSteps() {
  mealInstructionSteps = [];
  renderInstructionSteps();
}

function toggleServingsSelect() {
  const select = document.getElementById('meal-servings-select');
  if (select) select.click();
}

function updateServingsValue(select) {
  const display = document.getElementById('meal-servings-value');
  if (display) display.textContent = select.value;
}

function toggleCookTimeSelect() {
  const select = document.getElementById('meal-cooktime-select');
  if (select) select.click();
}

function updateCookTimeValue(select) {
  const display = document.getElementById('meal-cooktime-value');
  if (display) {
    if (!select.value) {
      display.textContent = '-';
      return;
    }
    const val = parseInt(select.value);
    if (val >= 60) {
      const hrs = Math.floor(val / 60);
      const mins = val % 60;
      display.textContent = mins > 0 ? `${hrs}h ${mins}m` : `${hrs} hour${hrs > 1 ? 's' : ''}`;
    } else {
      display.textContent = `${val} mins`;
    }
  }
}

function toggleNotesField() {
}

function updateAddMealSaveState() {
  const savePill = document.getElementById('header-save-pill');
  const addMealText = document.getElementById('add-meal-text');
  if (!savePill) return;
  const nameVal = (document.getElementById('meal-name-input')?.value || '').trim();
  const chips = document.getElementById('ingredient-chips');
  const hasChips = chips && chips.children.length > 0;
  const hasContent = nameVal.length > 0 || hasChips;
  if (hasContent) {
    savePill.style.color = '#F7941D';
    savePill.style.pointerEvents = '';
    savePill.style.opacity = '1';
    if (addMealText) addMealText.style.color = '#F7941D';
  } else {
    savePill.style.color = '#8E8E93';
    savePill.style.pointerEvents = 'none';
    savePill.style.opacity = '1';
    if (addMealText) addMealText.style.color = '#8E8E93';
  }
}
window.updateAddMealSaveState = updateAddMealSaveState;

function syncPriceCombined(selectEl, qtyId, unitId) {
  const parts = selectEl.value.split('|');
  document.getElementById(qtyId).value = parts[0];
  document.getElementById(unitId).value = parts[1];
  if (typeof _liveUpdateIngCost === 'function') _liveUpdateIngCost();
}
window.syncPriceCombined = syncPriceCombined;

function setPriceCombinedFromValues(combinedId, qty, unit) {
  const combo = document.getElementById(combinedId);
  if (!combo) return;
  const target = qty + '|' + unit;
  for (let i = 0; i < combo.options.length; i++) {
    if (combo.options[i].value === target) {
      combo.selectedIndex = i;
      return;
    }
  }
  const opt = document.createElement('option');
  opt.value = target;
  const noQtyUnits = ['each', 'pack'];
  opt.textContent = noQtyUnits.includes(unit) ? unit : qty + ' ' + unit;
  combo.appendChild(opt);
  combo.value = target;
}
window.setPriceCombinedFromValues = setPriceCombinedFromValues;

// Setup draft auto-save listeners
function setupMealDraftListeners() {
  const nameInput = document.getElementById('meal-name-input');
  const ingredientsInput = document.getElementById('meal-ingredients-input');
  const instructionInput = document.getElementById('meal-instruction-input');
  
  const debouncedSave = debounce(saveMealDraft, 500);
  
  const notesInput = document.getElementById('meal-notes-input');
  const servingsSelect = document.getElementById('meal-servings-select');
  const cookTimeSelect = document.getElementById('meal-cooktime-select');
  
  if (nameInput) {
    nameInput.addEventListener('input', () => { debouncedSave(); updateAddMealSaveState(); });
  }
  if (ingredientsInput) ingredientsInput.addEventListener('input', debouncedSave);
  if (notesInput) notesInput.addEventListener('input', debouncedSave);
  if (servingsSelect) servingsSelect.addEventListener('change', debouncedSave);
  if (cookTimeSelect) cookTimeSelect.addEventListener('change', debouncedSave);
  
  if (ingredientsInput) {
    ingredientsInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addIngredientChip();
      }
    });
  }
  if (instructionInput) {
    instructionInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addInstructionStep();
      }
    });
  }
}

// Note: toggleAddMealForm is called via onclick attribute in HTML

// ===== NAVIGATION FUNCTION =====
let currentSection = 'meals-section';
const sectionScrollPositions = {};
let mealsViewingRecipe = false; // Track if we're viewing a recipe from meals tab

function updateBottomNavActiveState(sectionId) {
  const navTabs = document.querySelectorAll('.nav-tab');
  navTabs.forEach(tab => {
    if (tab.getAttribute('data-section') === sectionId) {
      tab.classList.add('active');
    } else {
      tab.classList.remove('active');
    }
  });
}

function navigateToSection(sectionId) {
  // Track if navigating to recipe detail from meals
  if (sectionId === 'recipe-detail-section' && currentSection === 'meals-section') {
    mealsViewingRecipe = true;
  }
  
  // If clicking meals tab while viewing a recipe from meals, go back to recipe
  if (sectionId === 'meals-section' && mealsViewingRecipe && currentSection !== 'recipe-detail-section') {
    sectionId = 'recipe-detail-section';
  }
  
  // If going back to meals list from recipe detail, clear the flag
  if (sectionId === 'meals-section' && currentSection === 'recipe-detail-section') {
    mealsViewingRecipe = false;
  }
  
  // Always update bottom navigation active state (meals tab for recipe-detail and add-meal too)
  if ((sectionId === 'recipe-detail-section' && mealsViewingRecipe) || sectionId === 'add-meal-section' || sectionId === 'paste-recipe-section') {
    updateBottomNavActiveState('meals-section');
  } else {
    updateBottomNavActiveState(sectionId);
  }
  
  if (currentSection === sectionId) return;
  
  // Save current scroll position before switching
  sectionScrollPositions[currentSection] = window.scrollY || window.pageYOffset || 0;
  
  // Hide current section immediately
  const current = document.getElementById(currentSection);
  if (current) {
    current.classList.remove('active');
    current.style.display = 'none';
  }

  // Show target section immediately
  const targetSection = document.getElementById(sectionId);
  if (targetSection) {
    targetSection.style.display = 'block';
    targetSection.classList.add('active');
    currentSection = sectionId;
  }
  
  // Lock body scroll when recipe detail is open to prevent scroll momentum issues
  if (sectionId === 'recipe-detail-section') {
    document.body.classList.add('recipe-detail-open');
    // Measure fixed header height and set CSS variable for content offset
    requestAnimationFrame(() => {
      const header = document.getElementById('recipe-fixed-header');
      if (header) {
        const height = header.offsetHeight;
        document.documentElement.style.setProperty('--recipe-header-height', height + 'px');
      }
    });
  } else {
    document.body.classList.remove('recipe-detail-open');
  }
  
  // Show/hide docked grocery button
  updateDockedGroceryBtn(sectionId);

  // Show/hide grocery FAB based on current section
  updateGroceryFabVisibility(sectionId);
  
  // Show/hide meals FAB based on current section
  updateMealsFabVisibility(sectionId);
  
  // Show/hide planner FAB based on current section
  updatePlannerFabVisibility(sectionId);
  
  
  // Show/hide recipe back button based on current section
  updateRecipeBackButtonVisibility(sectionId);
  
  // Show/hide floating favourite button based on current section
  updateFloatingFavButtonVisibility(sectionId);
  
  // Update app header title and info button
  updateAppHeader(sectionId);
  
  // Restore scroll position for target section (or 0 if never visited)
  const savedPosition = sectionScrollPositions[sectionId] || 0;
  window.scrollTo(0, savedPosition);

  // Load section content immediately for critical sections
  if (sectionId === 'generator-section') {
    // Immediate mobile-friendly meal plan loading
    loadMobileMealPlan();
  } else if (sectionId === 'meals-section') {
    // Re-render meals to show updated favourites
    renderMeals();
  } else {
    // Use requestAnimationFrame for other sections
    requestAnimationFrame(() => {
      loadSectionContent(sectionId);
    });
  }
}

function loadMobileMealPlan() {
  // Try multiple methods immediately for mobile reliability
  let mealPlanLoaded = false;
  
  // Method 1: Check current variables
  if (lastGeneratedMeals && lastGeneratedMeals.length > 0) {
    displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
    mealPlanLoaded = true;
    console.log('📱 Displayed meal plan from memory');
  }
  
  // Method 2: Check global window variables
  if (!mealPlanLoaded && window.lastGeneratedMeals && window.lastGeneratedMeals.length > 0) {
    lastGeneratedMeals = window.lastGeneratedMeals;
    lastGenerationTitle = window.lastGenerationTitle || "Your Saved Meal Plan";
    lastGenerationType = window.lastGenerationType;
    displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
    mealPlanLoaded = true;
    console.log('📱 Displayed meal plan from window variables');
  }
  
  // Method 3: Force reload from storage
  if (!mealPlanLoaded) {
    setTimeout(() => {
      loadMealPlanFromStorage();
      if (lastGeneratedMeals && lastGeneratedMeals.length > 0) {
        displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
        console.log('📱 Displayed meal plan from forced storage reload');
      } else {
        checkAndDisplaySavedMealPlan();
      }
    }, 10);
  }
}

function loadSectionContent(sectionId) {
  switch(sectionId) {
    case 'generator-section':
      if (lastGeneratedMeals && lastGeneratedMeals.length > 0) {
        displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
      }
      break;
    case 'meals-section':
      const mealsGrid = document.getElementById('meals-grid');
      if (mealsGrid && !mealsGrid.hasChildNodes()) {
        renderMeals();
      }
      break;
    case 'grocery-section':
      const groceryListEl = document.getElementById('grocery-list');
      if (groceryListEl && !groceryListEl.hasChildNodes()) {
        renderGroceryList();
        updateTotal();
      }
      break;
  }
}

// ===== DATA FUNCTIONS =====
let isDataLoaded = false;
let isLoadingData = false;

async function loadData() {
  if (isDataLoaded || isLoadingData) return;
  isLoadingData = true;
  
  try {
    // Initialize defaults immediately for UI responsiveness
    initializeDefaults();
    
    // Load critical data synchronously for immediate UI response
    loadCriticalDataSync();
    
    // Force load meal plan data immediately for mobile
    await forceMobileMealPlanLoad();
    
    isDataLoaded = true;
    isLoadingData = false;
    
    // Load non-critical cloud data asynchronously without blocking UI
    if (window.requestIdleCallback) {
      window.requestIdleCallback(() => loadCloudDataAsync(), { timeout: 2000 });
    } else {
      setTimeout(() => loadCloudDataAsync(), 50);
    }

  } catch (error) {
    console.error('Critical error in loadData:', error);
    isLoadingData = false;
  }
}

function initializeDefaults() {
  if (!Array.isArray(meals)) meals = [...preloadedQuickMeals];
  if (!Array.isArray(customMeals)) customMeals = [];
  if (!Array.isArray(groceryList)) groceryList = [];
  if (!itemPrices || typeof itemPrices !== 'object') itemPrices = {};
  if (!itemQuantities || typeof itemQuantities !== 'object') itemQuantities = {};
  if (!itemAisles || typeof itemAisles !== 'object') itemAisles = {};
  if (!itemSources || typeof itemSources !== 'object') itemSources = {};
  if (!rememberedPrices || typeof rememberedPrices !== 'object') rememberedPrices = {};
  if (!rememberedAisles || typeof rememberedAisles !== 'object') rememberedAisles = {};
  if (!Array.isArray(customAisles)) customAisles = [
    'Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Bakery', 'Frozen',
    'Pantry', 'Beverages', 'Snacks', 'Condiments & Sauces', 'Health & Beauty', 'Household',
    'Aisle 1', 'Aisle 2', 'Aisle 3', 'Aisle 4', 'Aisle 5',
    'Aisle 6', 'Aisle 7', 'Aisle 8', 'Aisle 9', 'Aisle 10',
    'Aisle 11', 'Aisle 12', 'Aisle 13', 'Aisle 14', 'Aisle 15'
  ];
}

function loadCriticalDataSync() {
  loadQuickAddMemory();
  loadExcludedItems();
  
  try {
    // Theme is now loaded in initializeApp() before this function - don't override it
    // Just verify currentTheme is set
    if (!currentTheme || currentTheme === 'pink') {
      currentTheme = localStorage.getItem('colorTheme') || 'pink';
    }
    
    // Load basic meals - ensure we keep quick meals separate from custom meals
    const savedMeals = localStorage.getItem('meals');
    if (savedMeals) {
      const parsedMeals = JSON.parse(savedMeals);
      if (Array.isArray(parsedMeals)) {
        // Filter out any custom meals that might have been mixed in
        meals = parsedMeals.filter(meal => 
          typeof meal === 'string' && preloadedQuickMeals.includes(meal)
        );
        // If no valid quick meals, restore defaults
        if (meals.length === 0) {
          meals = [...preloadedQuickMeals];
        }
      }
    }

    // Load custom meals separately - ensure proper format
    const savedCustomMeals = localStorage.getItem('customMeals');
    if (savedCustomMeals) {
      try {
        const parsedCustomMeals = JSON.parse(savedCustomMeals);
        if (Array.isArray(parsedCustomMeals)) {
          customMeals = parsedCustomMeals.filter(meal => {
            // Handle both old string format and new object format
            if (typeof meal === 'string') {
              return false; // Skip old string format meals
            }
            return meal && 
                   typeof meal === 'object' && 
                   meal.name && 
                   typeof meal.name === 'string' &&
                   Array.isArray(meal.ingredients) &&
                   meal.ingredients.length > 0;
          });
          // Normalize notes: convert various old formats to proper arrays
          customMeals.forEach(meal => {
            if (typeof meal.notes === 'string' && meal.notes.trim()) {
              // Old string format - split by newlines
              meal.notes = meal.notes.split(/\n+/).map(n => n.trim()).filter(n => n);
            } else if (Array.isArray(meal.notes) && meal.notes.length === 1 && typeof meal.notes[0] === 'string') {
              // Single-element array that might contain comma-concatenated notes
              const singleNote = meal.notes[0];
              // Check if it looks like concatenated notes (contains sentence-ending patterns followed by comma)
              if (singleNote.includes('.,') || singleNote.includes('?,') || singleNote.includes('!,')) {
                // Split on period/question/exclamation followed by comma
                meal.notes = singleNote.split(/([.!?]),\s*/).reduce((acc, part, i, arr) => {
                  if (i % 2 === 0 && part.trim()) {
                    // Add the punctuation back if there's a following punctuation mark
                    const fullNote = part.trim() + (arr[i + 1] || '');
                    if (fullNote.trim()) acc.push(fullNote.trim());
                  }
                  return acc;
                }, []);
              }
            } else if (!Array.isArray(meal.notes)) {
              meal.notes = [];
            }
          });
          console.log('🍽️ Custom meals loaded from localStorage:', customMeals.length);
        }
      } catch (e) {
        console.warn('Error parsing custom meals from localStorage:', e);
        customMeals = []; // Reset to empty array on error
      }
    }

    syncCustomMealsFromRecipes();

    // Load saved meal plan for immediate display with multiple fallbacks
    loadMealPlanFromStorage();

    // Load grocery data from localStorage immediately for faster display
    // First try the legacy 'groceryData' format (from cloud sync)
    const savedGroceryData = localStorage.getItem('groceryData');
    if (savedGroceryData) {
      try {
        const groceryData = JSON.parse(savedGroceryData);
        if (groceryData && typeof groceryData === 'object') {
          groceryList = Array.isArray(groceryData.items) ? groceryData.items : [];
          itemPrices = groceryData.item_prices || {};
          itemQuantities = groceryData.item_quantities || {};
          itemAisles = groceryData.item_aisles || {};
          itemSources = groceryData.item_sources || {};
          rememberedPrices = groceryData.remembered_prices || {};
          rememberedAisles = groceryData.remembered_aisles || {};
          customAisles = Array.isArray(groceryData.custom_aisles) ? groceryData.custom_aisles : customAisles;
          
          console.log('🛒 Grocery data loaded from localStorage (groceryData format):', {
            items: groceryList.length,
            quantities: Object.keys(itemQuantities).length
          });
        }
      } catch (e) {
        console.warn('Error parsing grocery data from localStorage:', e);
      }
    }
    
    // Also load from individual keys (current save format) - these take priority if they exist
    try {
      const savedGroceryList = localStorage.getItem('groceryList');
      if (savedGroceryList) {
        const parsed = JSON.parse(savedGroceryList);
        if (Array.isArray(parsed)) groceryList = parsed;
      }
      
      const savedItemPrices = localStorage.getItem('itemPrices');
      if (savedItemPrices) itemPrices = JSON.parse(savedItemPrices) || {};
      
      const savedItemQuantities = localStorage.getItem('itemQuantities');
      if (savedItemQuantities) itemQuantities = JSON.parse(savedItemQuantities) || {};
      
      const savedItemAisles = localStorage.getItem('itemAisles');
      if (savedItemAisles) itemAisles = JSON.parse(savedItemAisles) || {};
      
      const savedItemSources = localStorage.getItem('itemSources');
      if (savedItemSources) itemSources = JSON.parse(savedItemSources) || {};
      
      const savedRememberedPrices = localStorage.getItem('rememberedPrices');
      if (savedRememberedPrices) rememberedPrices = JSON.parse(savedRememberedPrices) || {};
      
      const savedRememberedAisles = localStorage.getItem('rememberedAisles');
      if (savedRememberedAisles) rememberedAisles = JSON.parse(savedRememberedAisles) || {};
      
      const savedCustomAisles = localStorage.getItem('customAisles');
      if (savedCustomAisles) {
        const parsed = JSON.parse(savedCustomAisles);
        if (Array.isArray(parsed)) customAisles = parsed;
      }
      
      console.log('🛒 Grocery data loaded from individual keys:', {
        items: groceryList.length,
        sources: Object.keys(itemSources).length
      });
    } catch (e) {
      console.warn('Error loading grocery data from individual keys:', e);
    }
    
    // Migrate old itemQuantities format (number) to new format (array of {value, unit})
    migrateItemQuantities();
    
    // Migrate grocery items with embedded quantities in their names
    migrateEmbeddedQuantitiesInNames();
    
    // Clean up pantry-no-piece items that incorrectly have "piece" units
    migratePantryNoPieceItems();
  } catch (e) {
    console.warn('Error loading critical data:', e);
  }
}

function loadMealPlanFromStorage() {
  try {
    // Try multiple storage keys for better mobile compatibility
    const storageKeys = [
      'lastGeneratedMeals',
      'mealPlan_meals', 
      'backup_lastGeneratedMeals'
    ];
    
    let foundMeals = null;
    let foundTitle = null;
    let foundType = null;
    let foundSmartPlanner = false;
    
    for (const key of storageKeys) {
      const stored = localStorage.getItem(key);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            foundMeals = parsed;
            break;
          }
        } catch (e) {
          console.warn(`Error parsing ${key}:`, e);
        }
      }
    }
    
    if (foundMeals) {
      let retrievedTitle = localStorage.getItem('lastGenerationTitle') || 
                           localStorage.getItem('mealPlan_title') || 
                           "Your Saved Meal Plan";
      // Remove any emoji from retrieved title
      foundTitle = retrievedTitle.replace(/🍽️|🍴|📋|💡/g, '').trim();
      if (!foundTitle) foundTitle = "Your Saved Meal Plan";
                   
      foundType = localStorage.getItem('lastGenerationType') || 
                  localStorage.getItem('mealPlan_type') || 
                  (foundMeals.length === 1 ? 'single' : 'week');
      
      // Load the Smart Planner flag
      const smartPlannerStored = localStorage.getItem('lastPlanUsedSmartPlanner');
      foundSmartPlanner = smartPlannerStored === 'true';
      
      lastGeneratedMeals = foundMeals;
      lastGenerationTitle = foundTitle;
      lastGenerationType = foundType;
      lastPlanUsedSmartPlanner = foundSmartPlanner;
      
      // Store in multiple formats for mobile reliability
      window.lastGeneratedMeals = lastGeneratedMeals;
      window.lastGenerationTitle = lastGenerationTitle;
      window.lastGenerationType = lastGenerationType;
      window.lastPlanUsedSmartPlanner = lastPlanUsedSmartPlanner;
      
      // Store backup copies
      localStorage.setItem('backup_lastGeneratedMeals', JSON.stringify(lastGeneratedMeals));
      localStorage.setItem('mealPlan_meals', JSON.stringify(lastGeneratedMeals));
      localStorage.setItem('mealPlan_title', lastGenerationTitle);
      localStorage.setItem('mealPlan_type', lastGenerationType);
      localStorage.setItem('lastPlanUsedSmartPlanner', String(foundSmartPlanner));
      
      console.log('📱 Mobile meal plan loaded:', lastGeneratedMeals.length, 'meals');
    }
  } catch (e) {
    console.warn('Error loading meal plan from storage:', e);
  }
}

async function forceMobileMealPlanLoad() {
  // Additional mobile-specific loading attempt
  if (!lastGeneratedMeals || lastGeneratedMeals.length === 0) {
    // Try to load from Supabase if available
    if (typeof loadWeekPlanFromSupabase === 'function') {
      try {
        const cloudMealPlan = await loadWeekPlanFromSupabase();
        if (cloudMealPlan && cloudMealPlan.meals && cloudMealPlan.meals.length > 0) {
          lastGeneratedMeals = cloudMealPlan.meals;
          lastGenerationTitle = cloudMealPlan.title || "Your Saved Meal Plan";
          lastGenerationType = cloudMealPlan.type || (cloudMealPlan.meals.length === 1 ? 'single' : 'week');
          
          // Store in all formats for URL persistence
          window.lastGeneratedMeals = lastGeneratedMeals;
          window.lastGenerationTitle = lastGenerationTitle;
          window.lastGenerationType = lastGenerationType;
          
          saveToLocalStorageImmediate();
          console.log('📱 Mobile meal plan loaded from cloud:', lastGeneratedMeals.length, 'meals');
          
          // If we're currently on the generator section, display immediately
          if (currentSection === 'generator-section') {
            displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
          }
        }
      } catch (error) {
        console.warn('Error loading from cloud for mobile:', error);
      }
    }
  }
}

function loadCloudDataAsync() {
  // Use requestIdleCallback for better performance
  if (window.requestIdleCallback) {
    window.requestIdleCallback(() => {
      loadCloudDataBackground();
    });
  } else {
    setTimeout(() => {
      loadCloudDataBackground();
    }, 100);
  }
}

async function loadCloudDataBackground() {
  try {
    // Load meal plan first for URL persistence
    if (typeof loadWeekPlanFromSupabase === 'function' && (!lastGeneratedMeals || lastGeneratedMeals.length === 0)) {
      const cloudMealPlan = await loadWeekPlanFromSupabase();
      if (cloudMealPlan && cloudMealPlan.meals && cloudMealPlan.meals.length > 0) {
        lastGeneratedMeals = cloudMealPlan.meals;
        lastGenerationTitle = cloudMealPlan.title || "Your Saved Meal Plan";
        lastGenerationType = cloudMealPlan.type || (cloudMealPlan.meals.length === 1 ? 'single' : 'week');
        
        // Store in all formats for URL persistence
        window.lastGeneratedMeals = lastGeneratedMeals;
        window.lastGenerationTitle = lastGenerationTitle;
        window.lastGenerationType = lastGenerationType;
        
        saveToLocalStorageImmediate();
        console.log('📅 Meal plan loaded from cloud in background:', lastGeneratedMeals.length, 'meals');
        
        // If we're currently on the generator section, display immediately
        if (currentSection === 'generator-section') {
          requestAnimationFrame(() => {
            displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
          });
        }
      }
    }
    
    // Always try to load custom meals from cloud to ensure separation
    if (typeof loadCustomMealsFromCloud === 'function') {
      try {
        const cloudCustomMeals = await loadCustomMealsFromCloud();
        if (Array.isArray(cloudCustomMeals) && cloudCustomMeals.length > 0) {
          // Ensure we only store properly formatted custom meals
          const validCloudMeals = cloudCustomMeals.filter(meal => 
            meal && 
            typeof meal === 'object' && 
            meal.name && 
            typeof meal.name === 'string' &&
            Array.isArray(meal.ingredients) &&
            meal.ingredients.length > 0
          );
          
          if (validCloudMeals.length > 0) {
            customMeals = validCloudMeals;
            console.log('🍽️ Custom meals loaded from cloud:', customMeals.length);
            
            // Save to localStorage as backup
            try {
              localStorage.setItem('customMeals', JSON.stringify(customMeals));
            } catch (e) {
              console.warn('Could not save custom meals to localStorage:', e);
            }
            
            if (document.getElementById('meals-section')?.classList.contains('active')) {
              requestAnimationFrame(() => renderMeals());
            }
          } else {
            console.log('🍽️ No valid custom meals found in cloud storage');
          }
        } else {
          console.log('🍽️ No custom meals found in cloud storage, keeping local meals');
        }
      } catch (error) {
        console.warn('Error loading custom meals from cloud:', error);
      }
    }

    // Always try to load grocery data from cloud, even if we have local data
    if (typeof loadGroceryDataFromCloud === 'function') {
      const groceryData = await loadGroceryDataFromCloud();
      if (groceryData && typeof groceryData === 'object') {
        // Load the data regardless of current state to ensure we have the latest
        groceryList = Array.isArray(groceryData.items) ? groceryData.items : [];
        itemPrices = groceryData.item_prices || {};
        itemQuantities = groceryData.item_quantities || {};
        itemAisles = groceryData.item_aisles || {};
        // Preserve local itemSources if cloud doesn't have any (avoid overwriting with empty)
        const cloudSources = groceryData.item_sources || {};
        if (Object.keys(cloudSources).length > 0 || Object.keys(itemSources).length === 0) {
          itemSources = cloudSources;
        }
        rememberedPrices = groceryData.remembered_prices || {};
        rememberedAisles = groceryData.remembered_aisles || {};
        customAisles = Array.isArray(groceryData.custom_aisles) ? groceryData.custom_aisles : customAisles;
        
        // Migrate old itemQuantities format (number) to new format (array of {value, unit})
        migrateItemQuantities();
        
        // Migrate grocery items with embedded quantities in their names
        migrateEmbeddedQuantitiesInNames();
        
        migratePantryNoPieceItems();
        
        console.log('🛒 Grocery data loaded from cloud:', {
          items: groceryList.length,
          quantities: Object.keys(itemQuantities).length,
          prices: Object.keys(itemPrices).length,
          sources: Object.keys(itemSources).length
        });
        
        if (document.getElementById('grocery-section')?.classList.contains('active')) {
          requestAnimationFrame(() => {
            renderGroceryList();
            updateTotal();
          });
        }
      }
    }
  } catch (error) {
    console.warn('Background data loading failed:', error);
  }
}

// Optimized save operations with immediate localStorage and background cloud sync
let saveDataTimeout;
let isSaving = false;
let saveQueue = new Set();

async function saveData(forceImmediate = false) {
  if (isSaving && !forceImmediate) return;
  
  // Save to localStorage immediately for responsiveness
  saveToLocalStorageImmediate();
  
  if (forceImmediate) {
    await saveToCloudBackground();
    return;
  }
  
  // Debounce cloud saves to reduce server load
  if (saveDataTimeout) {
    clearTimeout(saveDataTimeout);
  }
  
  saveDataTimeout = setTimeout(() => {
    saveToCloudBackground();
  }, 2000); // Back to 2 seconds for better performance
}

function saveToLocalStorageImmediate() {
  try {
    // Ensure proper meal separation before saving
    const validQuickMeals = Array.isArray(meals) ? 
      meals.filter(meal => typeof meal === 'string') : 
      [...preloadedQuickMeals];
      
    const validCustomMeals = Array.isArray(customMeals) ? 
      customMeals.filter(meal => 
        meal && 
        typeof meal === 'object' && 
        meal.name && 
        Array.isArray(meal.ingredients)
      ) : [];

    const dataToSave = {
      meals: validQuickMeals,
      customMeals: validCustomMeals,
      groceryList: Array.isArray(groceryList) ? groceryList : [],
      itemPrices: itemPrices || {},
      itemQuantities: itemQuantities || {},
      itemAisles: itemAisles || {},
      itemSources: itemSources || {},
      rememberedPrices: rememberedPrices || {},
      rememberedAisles: rememberedAisles || {},
      customAisles: Array.isArray(customAisles) ? customAisles : []
      // NOTE: colorTheme is NOT saved here - it's managed independently by changeColorTheme()
    };

    // Batch localStorage operations
    Object.entries(dataToSave).forEach(([key, value]) => {
      localStorage.setItem(key, JSON.stringify(value));
    });
    
    console.log('💾 Data saved to localStorage:', {
      quickMeals: validQuickMeals.length,
      customMeals: validCustomMeals.length,
      groceryItems: dataToSave.groceryList.length
    });
  } catch (error) {
    console.warn('Error saving to localStorage:', error);
  }
}

async function saveToCloudBackground() {
  if (isSaving) return;
  isSaving = true;
  
  try {
    // Use requestIdleCallback for better performance
    if (window.requestIdleCallback) {
      window.requestIdleCallback(async () => {
        await performCloudSave();
        isSaving = false;
      });
    } else {
      await performCloudSave();
      isSaving = false;
    }
  } catch (error) {
    console.warn('Cloud save failed:', error);
    isSaving = false;
  }
}

async function performCloudSave() {
  try {
    const promises = [];
    
    if (typeof saveCustomMealsToCloud === 'function') {
      promises.push(saveCustomMealsToCloud());
    }
    if (typeof saveGroceryDataToCloud === 'function') {
      promises.push(saveGroceryDataToCloud());
    }
    
    await Promise.all(promises);
  } catch (error) {
    console.warn('Error in cloud save operations:', error);
  }
}

// ===== GROCERY LIST FUNCTIONS =====
function addToGroceryList(ingredient, options = {}) {
  // Ensure groceryList is an array
  if (!Array.isArray(groceryList)) {
    groceryList = [];
  }

  // Enhanced validation
  if (!ingredient || typeof ingredient !== 'string' || ingredient.trim().length === 0) {
    return;
  }

  // Clean the ingredient name
  const cleanIngredient = ingredient.trim();
  if (cleanIngredient.length > 50) {
    console.warn('Ingredient name too long, truncating:', cleanIngredient);
    ingredient = cleanIngredient.substring(0, 50);
  } else {
    ingredient = cleanIngredient;
  }

  // Normalize and extract embedded quantity/unit from the ingredient string
  const { groceryName, extractedQuantity, extractedUnit } = normalizeIngredientName(ingredient);
  const normalizedKey = groceryName.toLowerCase();
  
  let parsedQuantity;
  if (options.fromVoice) {
    parsedQuantity = { value: 0, unit: '' };
  } else if (extractedQuantity !== null) {
    parsedQuantity = { value: extractedQuantity, unit: extractedUnit || '' };
  } else {
    parsedQuantity = parseQuantityFromString(ingredient);
    if (parsedQuantity.isFallback && isPantryNoPieceItem(groceryName)) {
      parsedQuantity = { value: 0, unit: '' };
    }
  }
  
  const isStaple = isPantryStaple(groceryName);
  const stapleHasLargeQty = isStaple && isPantryStapleLargeQuantity(parsedQuantity.value, parsedQuantity.unit);
  
  if (isStaple && !stapleHasLargeQty) {
    parsedQuantity = { value: 0, unit: '' };
  }
  
  const existingItem = groceryList.find(item => {
    if (!item || !item.name) return false;
    const { groceryName: existingGroceryName } = normalizeIngredientName(item.name);
    return existingGroceryName.toLowerCase() === normalizedKey;
  });
  
  if (isStaple && !stapleHasLargeQty && existingItem) {
    return;
  }

  if (!existingItem) {
    // Use the normalized grocery name for display consistency
    const itemToAdd = groceryName;
    groceryList.push({name: itemToAdd});
    
    // Ensure quantities object exists
    if (!itemQuantities || typeof itemQuantities !== 'object') {
      itemQuantities = {};
    }
    
    // Initialize with the parsed quantity as an array
    itemQuantities[itemToAdd] = [{ value: parsedQuantity.value, unit: parsedQuantity.unit }];

    // Set remembered price if we have it (check both original and normalized)
    const ingredientKey = ingredient.toLowerCase();
    const normalizedPriceKey = groceryName.toLowerCase();
    if (rememberedPrices) {
      if (rememberedPrices[normalizedPriceKey]) {
        if (!itemPrices || typeof itemPrices !== 'object') {
          itemPrices = {};
        }
        itemPrices[itemToAdd] = rememberedPrices[normalizedPriceKey];
      } else if (rememberedPrices[ingredientKey]) {
        if (!itemPrices || typeof itemPrices !== 'object') {
          itemPrices = {};
        }
        itemPrices[itemToAdd] = rememberedPrices[ingredientKey];
      }
    }
    
    // Auto-assign aisle using the aisle memory system
    if (!itemAisles || typeof itemAisles !== 'object') {
      itemAisles = {};
    }
    const resolvedAisle = resolveAisleForItem(itemToAdd);
    if (resolvedAisle) {
      itemAisles[itemToAdd] = resolvedAisle;
    }
    
    console.log(`🛒 Added "${itemToAdd}" with ${formatQuantityDisplay(itemQuantities[itemToAdd])} (from "${ingredient}")`);
  } else {
    // Item already exists - merge quantities using the new system
    const existingItemName = existingItem.name;
    if (!itemQuantities || typeof itemQuantities !== 'object') {
      itemQuantities = {};
    }
    
    // Use addQuantityToItem for proper merging (sums same units, appends different units)
    addQuantityToItem(existingItemName, parsedQuantity);
    
    // Uncheck the item so it moves back to unchecked list
    if (checkedItems[existingItemName]) {
      checkedItems[existingItemName] = false;
      localStorage.setItem('checkedGroceryItems', JSON.stringify(checkedItems));
      console.log(`✅ Unchecked "${existingItemName}" since it was re-added`);
    }
    
    console.log(`📦 Updated quantity for "${existingItemName}" to ${formatQuantityDisplay(itemQuantities[existingItemName])} (merged from "${ingredient}")`);
  }
}

// Focus the grocery input field (for "Add Your First Item" button)
function focusGroceryInput() {
  const itemInput = document.getElementById('manual-item-input');
  if (itemInput) {
    itemInput.focus();
    itemInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

async function addManualItem() {
  const itemInput = document.getElementById('manual-item-input');
  const itemName = itemInput.value.trim();

  if (itemName) {
    addToGroceryList(itemName);
    
    // Add to Supabase
    await addGroceryItemToSupabase(itemName, 1, null, null);
    
    itemInput.value = '';
    renderGroceryList();
    updateTotal();
    await saveData();

    showCustomAlert(`"${itemName}" has been added to your grocery list!`, 'success', 'Item Added');
  }
}

function removeLastGenerationFromGrocery() {
  lastGeneratedMeals.forEach(meal => {
    removeMealIngredientsFromGrocery(meal);
  });
}

function removeMealIngredientsFromGrocery(mealName) {
  if (!mealName || mealName === "— Skipped —") return;
  
  let ingredients = [];

  // Get ingredients for the meal
  if (presetMeals[mealName]) {
    ingredients = presetMeals[mealName];
  } else {
    // Try exact match first, then case-insensitive match for custom meals
    let customMeal = customMeals.find(m => m.name === mealName);
    if (!customMeal) {
      customMeal = customMeals.find(m => m.name && m.name.toLowerCase() === mealName.toLowerCase());
    }
    if (customMeal && customMeal.ingredients) {
      ingredients = customMeal.ingredients;
    }
  }

  if (!Array.isArray(ingredients) || ingredients.length === 0) return;

  // Remove ingredients from grocery list using normalized matching
  ingredients.forEach(ingredient => {
    let ingredientName = typeof ingredient === 'string' ? ingredient : (ingredient.name || '');
    if (!ingredientName) return;
    
    // Use normalized name for matching
    const { groceryName } = normalizeIngredientName(ingredientName);
    const normalizedKey = groceryName.toLowerCase();
    
    const itemIndex = groceryList.findIndex(item => {
      if (!item || !item.name) return false;
      const { groceryName: existingGroceryName } = normalizeIngredientName(item.name);
      return existingGroceryName.toLowerCase() === normalizedKey;
    });

    if (itemIndex !== -1) {
      const itemName = groceryList[itemIndex].name;

      // If quantity > 1, just decrease it
      if (itemQuantities[itemName] && itemQuantities[itemName] > 1) {
        itemQuantities[itemName]--;
      } else {
        // Remove the item completely
        groceryList.splice(itemIndex, 1);
        delete itemQuantities[itemName];
        delete itemPrices[itemName];
      }
    }
  });

  renderGroceryList();
  updateTotal();
  saveData();
}

async function deleteGroceryItem(index) {
  const item = groceryList[index];
  
  // Delete from Supabase
  await deleteGroceryItemFromSupabase(item.name);
  
  delete itemQuantities[item.name];
  delete itemPrices[item.name];
  delete itemAisles[item.name];
  groceryList.splice(index, 1);
  renderGroceryList();
  updateTotal();
  await saveData();
}

async function deleteGroceryItemByIndex(index) {
  if (index >= 0 && index < groceryList.length) {
    await deleteGroceryItem(index);
  }
}

// Swipe to delete state
let swipeState = {
  activeContainer: null,
  startX: 0,
  startY: 0,
  currentX: 0,
  isHorizontal: null,
  directionLocked: false
};

// Bulk selection mode state
let isSelectionMode = false;
let selectedItems = new Set();
let longPressTimer = null;

function initSwipeToDelete() {
  const groceryListContainer = document.querySelector('.simple-grocery-list');
  if (!groceryListContainer) return;
  
  groceryListContainer.addEventListener('touchstart', handleSwipeTouchStart, { passive: true });
  groceryListContainer.addEventListener('touchmove', handleSwipeTouchMove, { passive: false });
  groceryListContainer.addEventListener('touchend', handleSwipeTouchEnd, { passive: true });
}

function handleSwipeTouchStart(e) {
  if (isSelectionMode) return;
  
  const container = e.target.closest('.swipe-container');
  if (!container) return;
  
  // Close any previously open swipe
  if (swipeState.activeContainer && swipeState.activeContainer !== container) {
    resetSwipeContainer(swipeState.activeContainer);
  }
  
  const touch = e.touches[0];
  swipeState.startX = touch.clientX;
  swipeState.startY = touch.clientY;
  swipeState.currentX = 0;
  swipeState.isHorizontal = null;
  swipeState.directionLocked = false;
  swipeState.activeContainer = container;
}

function handleSwipeTouchMove(e) {
  if (isSelectionMode) return;
  if (!swipeState.activeContainer) return;
  
  const touch = e.touches[0];
  const deltaX = touch.clientX - swipeState.startX;
  const deltaY = touch.clientY - swipeState.startY;
  
  // Detect direction in first 10px of movement
  if (!swipeState.directionLocked) {
    const absDeltaX = Math.abs(deltaX);
    const absDeltaY = Math.abs(deltaY);
    
    if (absDeltaX > 10 || absDeltaY > 10) {
      swipeState.isHorizontal = absDeltaX > absDeltaY;
      swipeState.directionLocked = true;
      
      if (!swipeState.isHorizontal) {
        // Vertical scroll - reset and allow normal scrolling
        resetSwipeContainer(swipeState.activeContainer);
        swipeState.activeContainer = null;
        return;
      }
    } else {
      return;
    }
  }
  
  if (!swipeState.isHorizontal) return;
  
  // Prevent vertical scrolling when swiping horizontally
  e.preventDefault();
  
  // Only allow left swipe (negative deltaX)
  const translateX = Math.min(0, deltaX);
  swipeState.currentX = translateX;
  
  const swipeContent = swipeState.activeContainer.querySelector('.swipe-content');
  if (swipeContent) {
    swipeState.activeContainer.classList.add('swiping');
    swipeContent.style.transform = `translateX(${translateX}px)`;
  }
}

function handleSwipeTouchEnd(e) {
  if (isSelectionMode) return;
  
  if (!swipeState.activeContainer || !swipeState.isHorizontal) {
    swipeState.activeContainer = null;
    return;
  }
  
  const container = swipeState.activeContainer;
  const containerWidth = container.offsetWidth;
  const threshold = containerWidth * 0.4;
  const swipeDistance = Math.abs(swipeState.currentX);
  
  if (swipeDistance >= threshold) {
    // Delete with animation
    const swipeContent = container.querySelector('.swipe-content');
    const itemIndex = parseInt(container.getAttribute('data-item-index'), 10);
    
    if (swipeContent && !isNaN(itemIndex)) {
      swipeContent.classList.add('deleting');
      setTimeout(() => {
        deleteGroceryItemByIndex(itemIndex);
      }, 250);
    }
  } else {
    // Snap back
    resetSwipeContainer(container);
  }
  
  swipeState.activeContainer = null;
  swipeState.isHorizontal = null;
  swipeState.directionLocked = false;
}

function resetSwipeContainer(container) {
  if (!container) return;
  const swipeContent = container.querySelector('.swipe-content');
  if (swipeContent) {
    container.classList.remove('swiping');
    swipeContent.style.transform = '';
    swipeContent.classList.remove('deleting');
  }
}

document.addEventListener('DOMContentLoaded', initSwipeToDelete);
document.addEventListener('DOMContentLoaded', initLongPressForSelection);

// Long press detection for grocery items bulk selection
let suppressNextClick = false;

function initLongPressForSelection() {
  const groceryListEl = document.querySelector('.simple-grocery-list');
  if (!groceryListEl) return;
  
  groceryListEl.addEventListener('touchstart', handleLongPressStart, { passive: true });
  groceryListEl.addEventListener('touchmove', handleLongPressCancel, { passive: true });
  groceryListEl.addEventListener('touchend', handleLongPressEnd);
  groceryListEl.addEventListener('mousedown', handleLongPressStart);
  groceryListEl.addEventListener('mousemove', handleLongPressCancel);
  groceryListEl.addEventListener('mouseup', handleLongPressEnd);
  
  groceryListEl.addEventListener('click', (e) => {
    if (!isSelectionMode) return;
    
    // Suppress click after long press to prevent undoing the auto-selection
    if (suppressNextClick) {
      suppressNextClick = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    
    e.preventDefault();
    e.stopPropagation();
    
    const container = e.target.closest('.swipe-container');
    if (!container) return;
    
    const itemIndex = parseInt(container.getAttribute('data-item-index'), 10);
    if (!isNaN(itemIndex)) {
      toggleItemSelection(container, itemIndex);
    }
  }, true);
}

function handleLongPressStart(e) {
  if (isSelectionMode) return;
  
  const container = e.target.closest('.swipe-container');
  if (!container) return;
  
  longPressTimer = setTimeout(() => {
    suppressNextClick = true;
    enterSelectionMode();
    const itemIndex = parseInt(container.getAttribute('data-item-index'), 10);
    if (!isNaN(itemIndex)) {
      toggleItemSelection(container, itemIndex);
    }
    // Scroll the held item to center of screen
    setTimeout(() => {
      container.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  }, 500);
}

function handleLongPressCancel() {
  if (longPressTimer) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }
}

function handleLongPressEnd() {
  handleLongPressCancel();
}

function enterSelectionMode() {
  isSelectionMode = true;
  selectedItems.clear();
  
  const groceryListEl = document.querySelector('.simple-grocery-list');
  if (groceryListEl) {
    groceryListEl.classList.add('selection-mode');
  }
  
  const actionBar = document.getElementById('bulkActionBar');
  if (actionBar) {
    actionBar.classList.add('visible');
  }
  
  updateBulkDeleteButton();
}

function exitSelectionMode() {
  isSelectionMode = false;
  selectedItems.clear();
  
  const groceryListEl = document.querySelector('.simple-grocery-list');
  if (groceryListEl) {
    groceryListEl.classList.remove('selection-mode');
    groceryListEl.querySelectorAll('.swipe-container').forEach(container => {
      container.classList.remove('selected');
      const checkboxWrapper = container.querySelector('.bulk-checkbox');
      const checkbox = container.querySelector('.bulk-select-checkbox');
      if (checkboxWrapper) checkboxWrapper.classList.remove('checked');
      if (checkbox) checkbox.checked = false;
    });
  }
  
  const actionBar = document.getElementById('bulkActionBar');
  if (actionBar) {
    actionBar.classList.remove('visible');
  }
}

function toggleItemSelection(container, itemIndex) {
  const checkboxWrapper = container.querySelector('.bulk-checkbox');
  const checkbox = container.querySelector('.bulk-select-checkbox');
  
  if (selectedItems.has(itemIndex)) {
    // Deselecting
    selectedItems.delete(itemIndex);
    container.classList.remove('selected');
    if (checkboxWrapper) {
      checkboxWrapper.classList.remove('checked');
    }
    if (checkbox) {
      checkbox.checked = false;
      checkbox.classList.remove('checked');
    }
  } else {
    // Selecting
    selectedItems.add(itemIndex);
    container.classList.add('selected');
    if (checkboxWrapper) {
      checkboxWrapper.classList.add('checked');
    }
    if (checkbox) {
      checkbox.checked = true;
      checkbox.classList.add('checked');
    }
  }
  updateBulkDeleteButton();
}

function updateBulkDeleteButton() {
  const btn = document.getElementById('bulkDeleteBtn');
  if (btn) {
    const count = selectedItems.size;
    btn.textContent = `Delete Selected (${count})`;
    btn.disabled = count === 0;
  }
}

async function bulkDeleteSelected() {
  if (selectedItems.size === 0) return;
  
  const indicesToDelete = Array.from(selectedItems).sort((a, b) => b - a);
  
  for (const index of indicesToDelete) {
    if (index >= 0 && index < groceryList.length) {
      const item = groceryList[index];
      if (item && item.name) {
        await deleteGroceryItemFromSupabase(item.name);
        delete itemQuantities[item.name];
        delete itemPrices[item.name];
        delete itemAisles[item.name];
        delete checkedItems[item.name];
      }
      groceryList.splice(index, 1);
    }
  }
  
  await saveData();
  exitSelectionMode();
  renderGroceryList();
  updateTotal();
  showCustomAlert(`Deleted ${indicesToDelete.length} item${indicesToDelete.length > 1 ? 's' : ''}!`, 'success');
}

function clearAllGroceryItems() {
  if (groceryList.length === 0) {
    showCustomAlert('Your grocery list is already empty!', 'info', 'List Empty');
    return;
  }

  // Show confirmation modal
  showClearGroceryConfirmModal();
}

function showClearGroceryConfirmModal() {
  // Remove existing modal if any
  const existingModal = document.getElementById('clear-grocery-confirm-modal');
  if (existingModal) existingModal.remove();
  
  const modal = document.createElement('div');
  modal.id = 'clear-grocery-confirm-modal';
  modal.innerHTML = `
    <div style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 10001; padding: 20px;">
      <div style="background: white; border-radius: 20px; padding: 24px; max-width: 320px; width: 100%; text-align: center;">
        <h3 style="color: #2D2D2D; margin-bottom: 12px; font-size: 18px;">Clear grocery list?</h3>
        <p style="color: #666666; margin-bottom: 20px; font-size: 14px;">This will remove all items from your list.</p>
        <div style="display: flex; gap: 12px; justify-content: center;">
          <button onclick="event.stopPropagation(); closeClearGroceryConfirmModal();" style="padding: 12px 24px; background: #F7941D; color: white; border: none; border-radius: 20px; font-weight: 600; cursor: pointer; font-family: 'Quicksand', sans-serif; box-shadow: 0 4px 12px rgba(247, 148, 29, 0.35);">Cancel</button>
          <button class="btn-destructive-text" onclick="confirmClearAllGroceryItems()" style="padding: 12px 24px; border-radius: 20px; font-weight: 600; cursor: pointer; font-family: 'Quicksand', sans-serif;">Clear All</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  
  modal.querySelector('div').addEventListener('click', (e) => {
    if (e.target === modal.querySelector('div')) closeClearGroceryConfirmModal();
  });
}

function closeClearGroceryConfirmModal() {
  const modal = document.getElementById('clear-grocery-confirm-modal');
  if (modal) {
    modal.style.pointerEvents = 'none';
    setTimeout(() => modal.remove(), 50);
  }
}

function confirmClearAllGroceryItems() {
  closeClearGroceryConfirmModal();
  
  // Force complete reset of all grocery-related data
  groceryList = [];
  itemQuantities = {};
  itemPrices = {};
  itemAisles = {};
  checkedItems = {};

  // Also clear excluded pantry items
  lastExcludedItems = [];
  saveExcludedItems();
  updateExcludedItemsUI();

  // Also clear any residual data that might interfere
  window.groceryList = [];
  window.itemQuantities = {};
  window.itemPrices = {};
  window.itemAisles = {};

  // Clear from localStorage immediately - remove all possible keys
  try {
    const keysToRemove = [
      'groceryList', 'itemQuantities', 'itemPrices', 'itemAisles', 'groceryData',
      'backup_groceryList', 'backup_itemQuantities', 'backup_itemPrices', 'backup_itemAisles',
      'checkedGroceryItems', EXCLUDED_ITEMS_KEY
    ];
    keysToRemove.forEach(key => localStorage.removeItem(key));
  } catch (error) {
    console.warn('⚠️ Error clearing grocery data from localStorage:', error);
  }

  // Save the cleared state to cloud storage
  if (typeof saveGroceryDataToCloud === 'function') {
    try {
      console.log('💾 Saving cleared grocery state to cloud');
      saveGroceryDataToCloud();
    } catch (error) {
      console.warn('⚠️ Error saving cleared grocery data to cloud:', error);
    }
  }

  console.log('🧹 All grocery data cleared completely - groceryList length:', groceryList.length);
  console.log('🧹 itemQuantities keys:', Object.keys(itemQuantities).length);

  renderGroceryList();
  updateTotal();
  saveData();
}

async function checkOffItem(index) {
  const item = groceryList[index];
  const itemKey = item.name.toLowerCase();

  // Check if we need to ask for aisle info
  if (!rememberedAisles[itemKey] && !itemAisles[item.name]) {
    currentAisleItem = item.name;
    showAisleModal();
    return;
  }

  // Check if we need to ask for price info
  if (!rememberedPrices[itemKey] && !itemPrices[item.name]) {
    currentPriceItem = item.name;
    showPriceModal();
    return;
  }

  // Check off in Supabase
  await checkOffGroceryItemInSupabase(item.name);

  // Remove item from list
  delete itemQuantities[item.name];
  delete itemAisles[item.name];
  groceryList.splice(index, 1);
  renderGroceryList();
  updateTotal();
  await saveData();
}

async function updateQuantity(itemName, change) {
  if (!itemQuantities[itemName] || !Array.isArray(itemQuantities[itemName])) {
    itemQuantities[itemName] = [];
  }
  
  // Find unitless/count quantity entry (empty unit or 'piece')
  const countIndex = itemQuantities[itemName].findIndex(q => !q.unit || q.unit === 'piece');
  
  if (countIndex >= 0) {
    const newValue = itemQuantities[itemName][countIndex].value + change;
    if (newValue <= 0) {
      itemQuantities[itemName].splice(countIndex, 1);
    } else {
      itemQuantities[itemName][countIndex].value = newValue;
      itemQuantities[itemName][countIndex].unit = '';
    }
  } else {
    if (change > 0) {
      itemQuantities[itemName].push({ value: change, unit: '' });
    }
  }

  // Update quantity in Supabase
  await updateGroceryItemInSupabase(itemName, { quantity: itemQuantities[itemName] });

  renderGroceryList();
  updateTotal();
  await saveData();
}

// Optimized rendering with reduced timeouts and better debouncing
let renderGroceryListTimeout;
let isRenderingGroceryList = false;

function renderGroceryList() {
  if (isRenderingGroceryList) return;
  
  if (renderGroceryListTimeout) {
    clearTimeout(renderGroceryListTimeout);
  }
  
  // Use immediate rendering for better responsiveness
  renderGroceryListTimeout = setTimeout(() => {
    renderGroceryListNow();
  }, 5);
}

function renderGroceryListNow() {
  if (isRenderingGroceryList) return;
  isRenderingGroceryList = true;
  
  migratePantryNoPieceItems();
  
  const groceryListElement = document.getElementById('grocery-list');
  if (!groceryListElement) {
    isRenderingGroceryList = false;
    return;
  }

  // Ensure groceryList is an array and has valid items
  if (!Array.isArray(groceryList)) {
    groceryList = [];
  }

  // Filter out invalid items more efficiently
  groceryList = groceryList.filter(item => item?.name);

  // Handle Clear All button visibility
  const clearAllBtn = document.getElementById('clear-all-grocery-btn');
  
  if (groceryList.length === 0) {
    // Clear list content
    groceryListElement.innerHTML = '';
    
    // Add empty state if not exists
    let emptyState = document.getElementById('grocery-empty-state');
    if (!emptyState) {
      emptyState = document.createElement('div');
      emptyState.id = 'grocery-empty-state';
      emptyState.style.textAlign = 'center';
      emptyState.style.padding = '60px 20px';
      emptyState.style.display = 'flex';
      emptyState.style.flexDirection = 'column';
      emptyState.style.alignItems = 'center';
      emptyState.style.justifyContent = 'center';
      emptyState.style.width = '100%';
      emptyState.innerHTML = `
        <p style="color: #666666; font-style: italic; margin-bottom: 24px; font-size: 16px;">Your grocery list is empty</p>
        <button onclick="expandGroceryInput()" class="btn-generate" style="max-width: 240px; width: 100%; font-size: 16px; padding: 14px 24px; border-radius: 12px; font-weight: 600;">
          Add Your First Item
        </button>
      `;
      groceryListElement.parentNode.insertBefore(emptyState, groceryListElement.nextSibling);
    } else {
      emptyState.style.display = 'flex';
    }
    
    if (clearAllBtn) clearAllBtn.style.display = 'none';
    updateExcludedItemsUI();
    isRenderingGroceryList = false;
    return;
  }
  
  // Remove empty state if list has items
  const emptyState = document.getElementById('grocery-empty-state');
  if (emptyState) emptyState.style.display = 'none';
  
  // Show Clear All button when list has items
  if (clearAllBtn) clearAllBtn.style.display = '';

  // Create document fragment for batch DOM operations
  const fragment = document.createDocumentFragment();
  
  // Group items by aisle, separating checked items
  const { itemsByAisle, noAisleItems, checkedItemsList } = groupItemsByAisleWithChecked();
  
  // Sort function for items within each aisle (alphabetical only, checked items are separate)
  const sortItems = (items) => {
    return items.sort((a, b) => a.name.localeCompare(b.name));
  };
  
  // Get sorted aisle names (priority aisles first in order, then other categories, then numbered aisles)
  const priorityAisles = ['Produce', 'Meat & Seafood', 'Dairy & Eggs'];
  const otherCategoryAisles = ['Bakery', 'Frozen', 'Pantry', 'Beverages', 'Snacks', 'Condiments & Sauces', 'Health & Beauty', 'Household'];
  const allCategoryAisles = [...priorityAisles, ...otherCategoryAisles];
  
  const aisleNames = Object.keys(itemsByAisle).sort((a, b) => {
    const aIsPriority = priorityAisles.includes(a);
    const bIsPriority = priorityAisles.includes(b);
    const aIsCategory = allCategoryAisles.includes(a);
    const bIsCategory = allCategoryAisles.includes(b);
    const aIsNumbered = a.startsWith('Aisle ');
    const bIsNumbered = b.startsWith('Aisle ');
    
    // Priority aisles first, in their defined order
    if (aIsPriority && bIsPriority) {
      return priorityAisles.indexOf(a) - priorityAisles.indexOf(b);
    }
    if (aIsPriority && !bIsPriority) return -1;
    if (!aIsPriority && bIsPriority) return 1;
    
    // Other category aisles next
    if (aIsCategory && !bIsCategory) return -1;
    if (!aIsCategory && bIsCategory) return 1;
    if (aIsCategory && bIsCategory) {
      return otherCategoryAisles.indexOf(a) - otherCategoryAisles.indexOf(b);
    }
    
    // Then numbered aisles in numeric order
    if (aIsNumbered && bIsNumbered) {
      const aNum = parseInt(a.replace('Aisle ', ''));
      const bNum = parseInt(b.replace('Aisle ', ''));
      return aNum - bNum;
    }
    
    // Alphabetical for everything else
    return a.localeCompare(b);
  });
  
  // Render unchecked items grouped by aisle
  aisleNames.forEach(aisleName => {
    const items = itemsByAisle[aisleName];
    if (items && items.length > 0) {
      // Add aisle header
      const header = createAisleHeader(aisleName);
      fragment.appendChild(header);
      
      // Add sorted items for this aisle
      sortItems(items).forEach(item => {
        const itemElement = createGroceryItemElement(item);
        fragment.appendChild(itemElement);
      });
    }
  });
  
  // Render unassigned unchecked items
  if (noAisleItems.length > 0) {
    const header = createAisleHeader('Unassigned', true);
    fragment.appendChild(header);
    
    sortItems(noAisleItems).forEach(item => {
      const itemElement = createGroceryItemElement(item);
      fragment.appendChild(itemElement);
    });
  }
  
  // Render checked items in a separate section at the bottom
  if (checkedItemsList.length > 0) {
    const checkedHeader = createAisleHeader('Checked');
    fragment.appendChild(checkedHeader);
    
    sortItems(checkedItemsList).forEach(item => {
      const itemElement = createGroceryItemElement(item);
      fragment.appendChild(itemElement);
    });
  }

  // Single DOM update
  groceryListElement.innerHTML = '';
  groceryListElement.appendChild(fragment);
  
  // Update excluded items UI
  updateExcludedItemsUI();
  
  isRenderingGroceryList = false;
}

function groupItemsByAisle() {
  const itemsByAisle = {};
  const noAisleItems = [];

  groceryList.forEach((item, index) => {
    if (!item?.name) return;
    
    const aisle = itemAisles[item.name] || rememberedAisles[item.name.toLowerCase()];
    const itemWithIndex = { ...item, originalIndex: index };
    
    if (aisle) {
      if (!itemsByAisle[aisle]) itemsByAisle[aisle] = [];
      itemsByAisle[aisle].push(itemWithIndex);
    } else {
      noAisleItems.push(itemWithIndex);
    }
  });

  return { itemsByAisle, noAisleItems };
}

function groupItemsByAisleWithChecked() {
  const itemsByAisle = {};
  const noAisleItems = [];
  const checkedItemsList = [];

  groceryList.forEach((item, index) => {
    if (!item?.name) return;
    
    const itemWithIndex = { ...item, originalIndex: index };
    const isChecked = checkedItems[item.name] || false;
    
    // If checked, add to checked section
    if (isChecked) {
      checkedItemsList.push(itemWithIndex);
      return;
    }
    
    // Otherwise group by aisle
    const aisle = itemAisles[item.name] || rememberedAisles[item.name.toLowerCase()];
    
    if (aisle) {
      if (!itemsByAisle[aisle]) itemsByAisle[aisle] = [];
      itemsByAisle[aisle].push(itemWithIndex);
    } else {
      noAisleItems.push(itemWithIndex);
    }
  });

  return { itemsByAisle, noAisleItems, checkedItemsList };
}

function createAisleHeader(text, isNoAisle = false) {
  const header = document.createElement('div');
  header.className = 'aisle-header';
  header.textContent = text;
  return header;
}

function createGroceryItemElement(item) {
  const li = document.createElement('li');
  li.className = 'swipe-container';
  li.setAttribute('data-item-index', item.originalIndex);
  li.innerHTML = createGroceryItemHTML(item);
  return li;
}

// Track checked off items
let checkedItems = JSON.parse(localStorage.getItem('checkedGroceryItems') || '{}');

function createGroceryItemHTML(item) {
  const quantities = itemQuantities[item.name];
  const isChecked = checkedItems[item.name] || false;
  const itemName = item.name.charAt(0).toUpperCase() + item.name.slice(1).toLowerCase();
  
  // Always show quantities - user wants to see what they need to buy
  const qtyDisplay = formatQuantityDisplay(quantities);
  
  const escapedName = item.name.replace(/'/g, "\\'");
  return `
    <div class="swipe-delete-bg"><span>Delete</span></div>
    <div class="swipe-content">
      <div class="bulk-checkbox">
        <input type="checkbox" class="bulk-select-checkbox">
      </div>
      <div class="simple-grocery-item ${isChecked ? 'checked' : ''}">
        <div class="grocery-checkbox ${isChecked ? 'checked' : ''}" onclick="toggleGroceryItem('${escapedName}', event)">
          ${isChecked ? '<svg viewBox="0 0 24 24" width="16" height="16"><polyline points="20 6 9 17 4 12" fill="none" stroke="white" stroke-width="3"/></svg>' : ''}
        </div>
        <div class="grocery-item-info" onclick="openEditGroceryModal('${escapedName}', event)">
          <span class="grocery-item-name">${itemName}</span>
          <span class="grocery-item-qty">${qtyDisplay}</span>
        </div>
      </div>
    </div>
  `;
}

function toggleGroceryItem(itemName, event) {
  // In selection mode, don't toggle check - let the selection handler work
  if (isSelectionMode) {
    return;
  }
  checkedItems[itemName] = !checkedItems[itemName];
  localStorage.setItem('checkedGroceryItems', JSON.stringify(checkedItems));
  renderGroceryList();
}

function renderGroceryItem(item, container) {
  const quantities = itemQuantities[item.name];
  // Always show quantities - user wants to see what they need to buy
  const qtyDisplay = formatQuantityDisplay(quantities);
  const price = itemPrices[item.name] || rememberedPrices[item.name.toLowerCase()];
  const aisle = itemAisles[item.name] || rememberedAisles[item.name.toLowerCase()];

  const li = document.createElement('li');
  li.innerHTML = `
    <div class="item-left">
      <input type="checkbox" class="check-item" onchange="checkOffItem(${item.originalIndex})">
      <span class="item-name">${item.name.charAt(0).toUpperCase() + item.name.slice(1).toLowerCase()}</span>
    </div>
    <div>
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 8px;">
        <div class="quantity-controls">
          <button onclick="updateQuantity('${item.name}', -1)">-</button>
          <span>${qtyDisplay}</span>
          <button onclick="updateQuantity('${item.name}', 1)">+</button>
        </div>
        ${aisle ? `
          <div class="aisle-display" onclick="editAisleForItem('${item.name}')" title="Click to edit aisle">${aisle}</div>
        ` : `
          <div class="quick-aisle-dropdown">
            <button class="aisle-button" onclick="toggleAisleDropdown('${item.name}')">Set Aisle</button>
            <div class="aisle-dropdown-content" id="aisle-dropdown-${item.name.replace(/[^a-zA-Z0-9]/g, '')}" style="display: none;">
              ${customAisles.map(aisle => 
                `<div class="aisle-option" onclick="quickAssignAisle('${item.name}', '${aisle}')">${aisle}</div>`
              ).join('')}
              <div class="aisle-option custom" onclick="showAisleModalForItem('${item.name}')">+ Custom Aisle</div>
            </div>
          </div>
        `}
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
        ${price ? 
          `<div class="price-display" onclick="editPrice('${item.name}')">$${price.toFixed(2)}</div>` :
          `<button class="price-button" onclick="editPrice('${item.name}')">Add Price</button>`
        }
        <button class="delete-button" onclick="deleteGroceryItem(${item.originalIndex})">🗑️</button>
      </div>
    </div>
  `;
  container.appendChild(li);
}

function toggleAisleDropdown(itemName) {
  const dropdownId = 'aisle-dropdown-' + itemName.replace(/[^a-zA-Z0-9]/g, '');
  const dropdown = document.getElementById(dropdownId);

  // Close all other dropdowns
  document.querySelectorAll('.aisle-dropdown-content').forEach(dd => {
    if (dd.id !== dropdownId) {
      dd.style.display = 'none';
    }
  });

  if (dropdown) {
    dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
  }
}

function showAisleModalForItem(itemName) {
  currentAisleItem = itemName;

  // Close any open dropdowns
  document.querySelectorAll('.aisle-dropdown-content').forEach(dd => {
    dd.style.display = 'none';
  });

  showAisleModal();
}

function editAisleForItem(itemName) {
  currentAisleItem = itemName;
  const currentAisle = itemAisles[itemName] || rememberedAisles[itemName.toLowerCase()];

  // Pre-fill the aisle input with current value
  const aisleInput = document.getElementById('aisle-input');
  if (aisleInput && currentAisle) {
    aisleInput.value = currentAisle;
  }

  showAisleModal();
}

function updateTotal() {
  let total = 0;
  groceryList.forEach(item => {
    const price = itemPrices[item.name];
    const quantities = itemQuantities[item.name];
    
    // With the new quantity array format, sum all quantity values for price calculation
    // This is a simplified approach - in reality, prices would need to be unit-aware
    let quantityCount = 1;
    if (Array.isArray(quantities) && quantities.length > 0) {
      // For price calculation, use the sum of all piece quantities, or 1 if no pieces
      const countQty = quantities.find(q => !q.unit || q.unit === 'piece');
      if (countQty) {
        quantityCount = countQty.value;
      } else {
        // Use the first quantity's value as a fallback
        quantityCount = quantities[0].value || 1;
      }
    } else if (typeof quantities === 'number') {
      // Fallback for old format
      quantityCount = quantities;
    }
    
    if (price) {
      total += price * quantityCount;
    }
  });

  const totalElement = document.getElementById('total-price');
  if (totalElement) {
    totalElement.textContent = `Estimated Total: $${total.toFixed(2)}`;
  }
}

// ===== MEAL MANAGEMENT FUNCTIONS =====
function clearGeneratedMeals() {
  lastGenerationType = null;
  lastGeneratedMeals = [];
  lastGenerationTitle = '';

  // Clear from localStorage
  localStorage.removeItem('lastGeneratedMeals');
  localStorage.removeItem('lastGenerationTitle');
  localStorage.removeItem('lastGenerationType');

  // Clear from Supabase
  if (typeof saveWeekPlanToSupabase === 'function') {
    try {
      saveWeekPlanToSupabase([], '');
    } catch (error) {
      console.warn('⚠️ Error clearing meal plan from Supabase:', error);
    }
  }

  const generatedMealsDiv = document.getElementById('generated-meals');
  if (generatedMealsDiv) {
    generatedMealsDiv.innerHTML = '';
  }

  console.log('📅 Meal plan cleared completely');
}

function rerollMeals() {
  if (!lastGenerationType) return;

  // Regenerate based on the last generation type
  switch (lastGenerationType) {
    case 'single':
      generateSingleMeal();
      break;
    case 'singleCustom':
      generateSingleCustomMeal();
      break;
    case 'week':
      generate7DayMealPlan(getSmartPlannerPreference());
      break;
    case 'weekCustom':
      generate7DayCustomMealPlan();
      break;
  }
}

function cancelMeal(mealIndex) {
  if (mealIndex >= 0 && mealIndex < lastGeneratedMeals.length) {
    const cancelledMeal = lastGeneratedMeals[mealIndex];

    // Save original value before skipping for restore
    skippedOriginalMeals[mealIndex] = cancelledMeal;

    // Set to null to show the "+ Add Meal" slot
    lastGeneratedMeals[mealIndex] = null;

    // Update the display
    displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
  }
}

function rerollSingleMeal(mealIndex) {
  if (mealIndex < 0 || mealIndex >= lastGeneratedMeals.length) return;

  const oldMeal = lastGeneratedMeals[mealIndex];
  if (!oldMeal || oldMeal === "— Skipped —") return;

  // Get available meals based on the generation type
  let availableMeals = [];

  if (lastGenerationType === 'singleCustom' || lastGenerationType === 'weekCustom') {
    availableMeals = customMeals.filter(m => m && m.name).map(m => m.name);
  } else {
    const presetMealNames = Object.keys(presetMeals);
    const customMealNames = customMeals.filter(m => m && m.name).map(m => m.name);
    const allMealNames = [...meals.filter(m => m), ...customMealNames];
    availableMeals = [...presetMealNames, ...allMealNames];
  }

  // Filter out meals that are already in the plan (case-insensitive comparison)
  const availableForReroll = availableMeals.filter(meal => 
    !lastGeneratedMeals.some(m => m && m.toLowerCase && meal.toLowerCase && m.toLowerCase() === meal.toLowerCase())
  );

  // If no unique meals available, allow duplicates
  let mealsToChooseFrom = availableForReroll.length > 0 ? availableForReroll : availableMeals;

  if (mealsToChooseFrom.length > 0) {
    // Select a new random meal
    const newMeal = mealsToChooseFrom[Math.floor(Math.random() * mealsToChooseFrom.length)];

    // Replace the meal in the array (does not affect grocery list)
    lastGeneratedMeals[mealIndex] = newMeal;

    // Update the display
    displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
  }
}

function restoreMeal(mealIndex) {
  if (mealIndex >= 0 && mealIndex < lastGeneratedMeals.length) {
    // Check if we have a saved original value to restore
    if (skippedOriginalMeals.hasOwnProperty(mealIndex)) {
      const originalValue = skippedOriginalMeals[mealIndex];
      lastGeneratedMeals[mealIndex] = originalValue;
      delete skippedOriginalMeals[mealIndex];
      
      // Add ingredients back if it was a real meal (not null/empty)
      if (originalValue && originalValue !== null) {
        addMealIngredientsToGrocery([originalValue]);
      }
      
      displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
      return;
    }
    
    // Fallback: Generate a new random meal if no original saved
    let availableMeals = [];

    if (lastGenerationType === 'singleCustom' || lastGenerationType === 'weekCustom') {
      availableMeals = customMeals.map(m => m.name);
    } else {
      const presetMealNames = Object.keys(presetMeals);
      const allMealNames = [...meals, ...customMeals.map(m => m.name)];
      availableMeals = [...presetMealNames, ...allMealNames];
    }

    if (availableMeals.length > 0) {
      const newMeal = availableMeals[Math.floor(Math.random() * availableMeals.length)];
      lastGeneratedMeals[mealIndex] = newMeal;

      // Add new meal ingredients to grocery list
      addMealIngredientsToGrocery([newMeal]);

      // Update the display
      displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
    }
  }
}

// ===== GROCERY LIST CONFIRMATION MODAL =====
function showCreateGroceryConfirmModal(mealsToAdd, onConfirm) {
  const existingModal = document.getElementById('create-grocery-confirm-modal');
  if (existingModal) existingModal.remove();
  
  const excludePantry = getExcludePantryPreference();
  
  const modal = document.createElement('div');
  modal.id = 'create-grocery-confirm-modal';
  modal.innerHTML = `
    <div style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 10001; padding: 20px;">
      <div style="background: white; border-radius: 20px; padding: 24px; max-width: 340px; width: 100%; text-align: left;">
        <h3 style="color: #2D2D2D; margin-bottom: 16px; font-size: 18px; text-align: center; font-weight: 600;">Create Grocery List</h3>
        
        <label style="display: flex; align-items: flex-start; gap: 12px; cursor: pointer; margin-bottom: 8px;">
          <input type="checkbox" id="exclude-pantry-checkbox" ${excludePantry ? 'checked' : ''} style="width: 20px; height: 20px; margin-top: 2px; accent-color: #F7941D; flex-shrink: 0;">
          <span style="color: #2D2D2D; font-size: 15px; font-weight: 500;">Exclude common items (recommended)</span>
        </label>
        
        <p style="color: #888888; font-size: 13px; margin-left: 32px; margin-bottom: 24px; line-height: 1.4;">Excludes pantry staples like salt, oil, spices, and basic condiments</p>
        
        <div class="modal-buttons">
          <button id="confirm-grocery-modal-btn">Create Grocery List</button>
          <button id="cancel-grocery-modal-btn">Cancel</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  
  // Handle backdrop click
  modal.querySelector('div').addEventListener('click', (e) => {
    if (e.target === modal.querySelector('div')) closeCreateGroceryConfirmModal();
  });
  
  // Handle cancel button
  document.getElementById('cancel-grocery-modal-btn').addEventListener('click', () => {
    closeCreateGroceryConfirmModal();
  });
  
  // Handle confirm button
  document.getElementById('confirm-grocery-modal-btn').addEventListener('click', () => {
    const excludeChecked = document.getElementById('exclude-pantry-checkbox').checked;
    setExcludePantryPreference(excludeChecked);
    closeCreateGroceryConfirmModal();
    onConfirm(excludeChecked);
  });
}

function closeCreateGroceryConfirmModal() {
  const modal = document.getElementById('create-grocery-confirm-modal');
  if (modal) {
    modal.style.pointerEvents = 'none';
    setTimeout(() => modal.remove(), 50);
  }
}

// ===== GENERATE PLAN CONFIRMATION MODAL =====
function showGeneratePlanConfirmModal(onConfirm) {
  const existingModal = document.getElementById('generate-plan-confirm-modal');
  if (existingModal) existingModal.remove();
  
  const smartPlannerEnabled = getSmartPlannerPreference();
  
  const prefOptions = [
    { id: 'smart-planner-checkbox', label: 'Smart Planner (reduce food waste)', desc: 'Schedules meals with fresh ingredients earlier in the week', checked: smartPlannerEnabled },
    { id: 'pref-quick-meals', label: 'Quick meals', desc: 'Only include meals under 20 minutes', checked: false },
    { id: 'pref-budget-meals', label: 'Budget meals', desc: 'Prioritise meals under $6 per serving', checked: false },
    { id: 'pref-high-variety', label: 'High variety', desc: 'Avoid repeating similar proteins across the week', checked: false }
  ];

  const rowsHtml = prefOptions.map(opt => `
    <label class="plan-pref-row">
      <span class="plan-pref-check">
        <input type="checkbox" id="${opt.id}" ${opt.checked ? 'checked' : ''}>
        <span class="plan-pref-checkmark"></span>
      </span>
      <span class="plan-pref-text">
        <span class="plan-pref-label">${opt.label}</span>
        <span class="plan-pref-desc">${opt.desc}</span>
      </span>
    </label>
  `).join('');

  const modal = document.createElement('div');
  modal.id = 'generate-plan-confirm-modal';
  modal.innerHTML = `
    <div class="plan-modal-backdrop">
      <div class="plan-modal-card">
        <h3 class="plan-modal-title">Plan My Week</h3>
        <p class="plan-modal-section-label">Planning preferences</p>
        ${rowsHtml}
        <div class="plan-modal-actions">
          <button id="cancel-plan-modal-btn" class="plan-modal-cancel">Cancel</button>
          <button id="confirm-plan-modal-btn" class="plan-modal-confirm">Generate Plan</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  
  modal.querySelector('.plan-modal-backdrop').addEventListener('click', (e) => {
    if (e.target === modal.querySelector('.plan-modal-backdrop')) closeGeneratePlanConfirmModal();
  });
  
  document.getElementById('cancel-plan-modal-btn').addEventListener('click', () => {
    closeGeneratePlanConfirmModal();
  });
  
  document.getElementById('confirm-plan-modal-btn').addEventListener('click', () => {
    const smartPlannerChecked = document.getElementById('smart-planner-checkbox').checked;
    const quickMealsChecked = document.getElementById('pref-quick-meals').checked;
    const budgetMealsChecked = document.getElementById('pref-budget-meals').checked;
    const highVarietyChecked = document.getElementById('pref-high-variety').checked;
    setSmartPlannerPreference(smartPlannerChecked);
    closeGeneratePlanConfirmModal();
    onConfirm(smartPlannerChecked, { quickMeals: quickMealsChecked, budgetMeals: budgetMealsChecked, highVariety: highVarietyChecked });
  });
}

function closeGeneratePlanConfirmModal() {
  const modal = document.getElementById('generate-plan-confirm-modal');
  if (modal) {
    modal.style.pointerEvents = 'none';
    setTimeout(() => modal.remove(), 50);
  }
}

async function generateGroceryListFromMeals() {
  console.log('🛒 generateGroceryListFromMeals called, lastGeneratedMeals:', lastGeneratedMeals);
  
  // Ensure we have the latest meal data
  if (!lastGeneratedMeals || !Array.isArray(lastGeneratedMeals) || lastGeneratedMeals.length === 0) {
    // Try to reload from storage
    loadMealPlanFromStorage();
    
    if (!lastGeneratedMeals || !Array.isArray(lastGeneratedMeals) || lastGeneratedMeals.length === 0) {
      showCustomAlert('Please generate some meals first!', 'warning', 'No Meals Generated');
      return;
    }
  }

  // Filter out skipped entries
  const actualMeals = lastGeneratedMeals.filter(meal => meal && meal !== "— Skipped —");

  if (actualMeals.length === 0) {
    showCustomAlert('No meals to add ingredients from - only skipped days!', 'warning', 'No Ingredients to Add');
    return;
  }

  // Show confirmation modal with pantry exclusion option
  showCreateGroceryConfirmModal(actualMeals, (excludePantryItems) => {
    console.log('🛒 Adding ingredients from meals:', actualMeals);
    console.log('🛒 Exclude pantry items:', excludePantryItems);
    console.log('🛒 Merging with existing grocery list - current items:', groceryList.length);
    
    // Clear previous excluded items before generating new list
    lastExcludedItems = [];
    
    // Add ingredients from meals, merging with existing grocery list
    addMealIngredientsToGrocery(actualMeals, excludePantryItems);
    
    // Save excluded items for review UI
    if (excludePantryItems && lastExcludedItems.length > 0) {
      saveExcludedItems();
    } else {
      clearExcludedItems();
    }

    // Save grocery list to localStorage
    saveData();

    // Force re-render of grocery list
    setTimeout(() => {
      renderGroceryList();
      updateTotal();
    }, 100);

    // Show confirmation and navigate to grocery list
    showCustomAlert('Your grocery list is ready.<br><span style="color: #F7941D; font-size: 13px; font-weight: 500; display: block; margin-top: 8px;">Please tick off items you already have before shopping</span>', 'success', 'Ingredients added', () => {
      navigateToSection('grocery-section');
    });
  });
}

// ===== MEAL FUNCTIONS =====
function hasAddMealFormData() {
  const nameInput = document.getElementById('meal-name-input');
  const notesInput = document.getElementById('meal-notes-input');
  
  if (nameInput && nameInput.value.trim()) return true;
  if (mealIngredientChips && mealIngredientChips.length > 0) return true;
  if (mealInstructionSteps && mealInstructionSteps.length > 0) return true;
  if (notesInput && notesInput.value.trim()) return true;
  return false;
}

function handleAddMealCancel() {
  discardMealForm();
}

function showDiscardConfirmation() {
  const modal = document.getElementById('discard-confirm-modal');
  if (modal) modal.classList.add('show');
}

function closeDiscardConfirmation() {
  const modal = document.getElementById('discard-confirm-modal');
  if (modal) modal.classList.remove('show');
}

function discardMealForm() {
  closeDiscardConfirmation();
  const nameInput = document.getElementById('meal-name-input');
  const ingredientsInput = document.getElementById('meal-ingredients-input');
  const instructionInput = document.getElementById('meal-instruction-input');
  const notesInput = document.getElementById('meal-notes-input');
  const sSelect = document.getElementById('meal-servings-select');
  const sValue = document.getElementById('meal-servings-value');
  const ctSelect = document.getElementById('meal-cooktime-select');
  const ctValue = document.getElementById('meal-cooktime-value');
  if (nameInput) nameInput.value = '';
  if (ingredientsInput) ingredientsInput.value = '';
  if (instructionInput) instructionInput.value = '';
  if (notesInput) { notesInput.value = ''; notesInput.style.height = 'auto'; }
  clearIngredientChips();
  clearInstructionSteps();
  if (sSelect) sSelect.value = '2';
  if (sValue) sValue.textContent = '2';
  if (ctSelect) ctSelect.value = '';
  if (ctValue) ctValue.textContent = '-';
  clearMealDraft();
  navigateToSection('meals-section');
}

function saveMealAndClose() {
  closeDiscardConfirmation();
  addCustomMeal();
}

async function addCustomMeal() {
  const addBtn = document.getElementById('add-meal-btn');
  const addBtnText = document.getElementById('add-meal-text');
  const addBtnLoading = document.getElementById('add-meal-loading');
  
  // Set loading state
  if (addBtn && addBtnText && addBtnLoading) {
    addBtn.disabled = true;
    addBtnText.style.display = 'none';
    addBtnLoading.style.display = 'inline';
  }
  
  try {
    const nameInput = document.getElementById('meal-name-input');
    const ingredientsInput = document.getElementById('meal-ingredients-input');
    const instructionInput = document.getElementById('meal-instruction-input');

    if (!nameInput) {
      showCustomAlert('Form elements not found!', 'error', 'Error');
      return;
    }

    const mealName = nameInput.value.trim();
    // Auto-add any text left in the instruction input
    const pendingStepText = instructionInput ? instructionInput.value.trim() : '';
    if (pendingStepText) {
      mealInstructionSteps.push(pendingStepText);
      instructionInput.value = '';
      renderInstructionSteps();
    }
    const instructions = getInstructionSteps();
    const notesInput = document.getElementById('meal-notes-input');
    const notesText = notesInput ? notesInput.value.trim() : '';
    const notes = notesText ? notesText.split(/\n+/).map(n => n.trim()).filter(n => n) : [];
    const servingsSelect = document.getElementById('meal-servings-select');
    const servings = servingsSelect ? parseInt(servingsSelect.value) : 2;
    const cookTimeSelect = document.getElementById('meal-cooktime-select');
    const cookTimeRaw = cookTimeSelect ? cookTimeSelect.value : '';
    const cookTime = cookTimeRaw ? parseInt(cookTimeRaw) : null;

    // Auto-add any text left in the ingredient input
    const pendingIngredientText = ingredientsInput ? ingredientsInput.value.trim() : '';
    if (pendingIngredientText) {
      const pending = pendingIngredientText.split(/[,\n]+/).map(s => s.trim()).filter(s => s);
      pending.forEach(item => {
        if (!mealIngredientChips.includes(item)) {
          mealIngredientChips.push(item);
        }
      });
      if (ingredientsInput) ingredientsInput.value = '';
      renderIngredientChips();
    }
    const ingredients = getIngredientChips();

    // Enhanced validation - only name is required
    if (!mealName) {
      showCustomAlert('Please enter a meal name!', 'warning', 'Missing Information');
      nameInput.focus();
      return;
    }

    if (mealName.length > 50) {
      showCustomAlert('Meal name is too long (max 50 characters)!', 'warning', 'Invalid Input');
      nameInput.focus();
      return;
    }

    // Ingredients are now optional - just validate max count if provided
    if (ingredients.length > 50) {
      showCustomAlert('Too many ingredients (max 50)!', 'warning', 'Invalid Input');
      if (ingredientsInput) ingredientsInput.focus();
      return;
    }

    // Ensure customMeals is initialized
    if (!Array.isArray(customMeals)) {
      customMeals = [];
    }

    const parsedIngredients = ingredients.map(ing => {
      const parsed = parseIngredientString(ing);
      console.log(`🔍 Parsed ingredient: "${ing}" → name="${parsed.name}", qty=${parsed.quantity}, unit="${parsed.unit}", fallback=${parsed.isFallback}`);
      const qty = (parsed.isFallback && isPantryNoPieceItem(parsed.name)) ? null : parsed.quantity;
      const normalized = normalizeIngredientName(parsed.name);
      return {
        name: parsed.name,
        quantity: qty,
        unit: parsed.unit,
        ingredient_key: normalized.groceryName || parsed.name.toLowerCase().trim()
      };
    });

    const customMeal = {
      name: mealName,
      ingredients: parsedIngredients,
      instructions: instructions,
      notes: notes,
      servings: servings,
      cookingTime: cookTime,
      isCustom: true
    };

    const existsInCustom = customMeals.some(meal => 
      meal && meal.name && meal.name.toLowerCase() === mealName.toLowerCase()
    );
    const existsInSimple = Array.isArray(meals) && meals.some(meal => 
      typeof meal === 'string' && meal.toLowerCase() === mealName.toLowerCase()
    );

    if (!existsInCustom && !existsInSimple) {
      try {
        updateMealCost(customMeal);
        customMeals.push(customMeal);
        nameInput.value = '';
        if (ingredientsInput) ingredientsInput.value = '';
        if (instructionInput) instructionInput.value = '';
        if (notesInput) notesInput.value = '';
        clearIngredientChips();
        clearInstructionSteps();
        const sSelect = document.getElementById('meal-servings-select');
        const sValue = document.getElementById('meal-servings-value');
        if (sSelect) sSelect.value = '2';
        if (sValue) sValue.textContent = '2';
        const ctSelect = document.getElementById('meal-cooktime-select');
        const ctValue = document.getElementById('meal-cooktime-value');
        if (ctSelect) ctSelect.value = '';
        if (ctValue) ctValue.textContent = '-';
        
        // Clear draft on successful save
        clearMealDraft();
        
        // Save immediately for custom meals
        await saveData(true);
        
        // Render after saving
        renderMeals();
        
        // Navigate back to meals section
        navigateToSection('meals-section');
        
        showCustomAlert(`"${mealName}" has been added to your meals!`, 'success', 'Meal Added');
      } catch (error) {
        console.error('Error adding custom meal:', error);
        // Remove the meal if save failed
        const mealIndex = customMeals.findIndex(m => m.name === mealName);
        if (mealIndex > -1) {
          customMeals.splice(mealIndex, 1);
        }
        showCustomAlert('Failed to add meal. Please try again.', 'error', 'Error');
      }
    } else {
      showCustomAlert('A meal with this name already exists!', 'warning', 'Duplicate Meal');
    }
  } catch (error) {
    console.error('Critical error in addCustomMeal:', error);
    showCustomAlert('An unexpected error occurred. Please refresh the page and try again.', 'error', 'Critical Error');
  } finally {
    // Reset loading state
    if (addBtn && addBtnText && addBtnLoading) {
      addBtn.disabled = false;
      addBtnText.style.display = 'inline';
      addBtnLoading.style.display = 'none';
    }
  }
}



async function deleteMeal(index, isCustom = false) {
  const mealName = isCustom ? customMeals[index]?.name : meals[index];
  const confirmed = confirm(`Are you sure you want to delete "${mealName}"?`);
  if (!confirmed) return;
  
  if (isCustom) {
    customMeals.splice(index, 1);
  } else {
    meals.splice(index, 1);
  }
  
  if (mealName) {
    const recipeIndex = recipes.findIndex(r => r.title === mealName);
    if (recipeIndex !== -1) {
      recipes.splice(recipeIndex, 1);
      saveRecipes();
    }
  }
  
  renderMeals();
  await saveData();
}

let isRenderingMeals = false;
let currentMealSort = 'recent';
let currentMealChip = 'all';
let mealLastUsed = JSON.parse(localStorage.getItem('mealLastUsed') || '{}');

function trackMealUsed(mealName) {
  mealLastUsed[mealName] = Date.now();
  localStorage.setItem('mealLastUsed', JSON.stringify(mealLastUsed));
}

function toggleMealFavourite(mealName, event) {
  if (event) event.stopPropagation();
  mealFavourites[mealName] = !mealFavourites[mealName];
  saveMealFavourites();
  
  // Sync with recipe saved state
  const recipe = recipes.find(r => r.title === mealName);
  if (recipe) {
    recipe.saved = mealFavourites[mealName];
    saveRecipes();
    // Update recipe page heart if currently viewing this recipe
    if (currentRecipe && currentRecipe.title === mealName) {
      updateSaveButtonState(recipe.saved);
    }
  }
  
  renderMeals();
}

function isMealFavourited(mealName) {
  return mealFavourites[mealName] === true;
}

let currentMealSearch = '';

function filterMealsBySearch(query) {
  currentMealSearch = query.trim().toLowerCase();
  renderMeals();
}

function changeMealSort(sortType) {
  currentMealSort = sortType;
  const pillText = document.getElementById('sort-pill-text');
  const select = document.getElementById('meals-sort-filter');
  if (pillText && select) {
    const selected = select.options[select.selectedIndex];
    if (selected) pillText.textContent = selected.text;
  }
  renderMeals();
}

function setMealChip(chip) {
  currentMealChip = chip;
  const chips = document.querySelectorAll('#meals-filter-chips .meals-chip');
  chips.forEach(c => {
    c.classList.toggle('active', c.dataset.chip === chip);
  });
  renderMeals();
}
window.setMealChip = setMealChip;

function renderMeals() {
  if (isRenderingMeals) return;
  isRenderingMeals = true;
  
  const mealsGrid = document.getElementById('meals-grid');
  if (!mealsGrid) {
    isRenderingMeals = false;
    return;
  }

  // Collect all meals into a unified array
  let allMeals = [];
  
  if (Array.isArray(meals)) {
    meals.forEach((meal, index) => {
      if (typeof meal === 'string') {
        const recipe = recipes.find(r => r.title === meal);
        allMeals.push({
          name: meal,
          isCustom: false,
          index: index,
          dateAdded: index,
          cookTime: recipe ? (recipe.cookingTime || Infinity) : Infinity,
          costPerServing: recipe ? (recipe.costPerServing || 0) : 0,
          ingredientCount: (recipe && recipe.ingredients) ? recipe.ingredients.length : 0
        });
      }
    });
  }

  if (Array.isArray(customMeals)) {
    customMeals.forEach((meal, index) => {
      if (meal && typeof meal === 'object' && meal.name && Array.isArray(meal.ingredients)) {
        if (allMeals.some(m => m.name === meal.name)) return;
        const recipe = recipes.find(r => r.title === meal.name);
        const ct = (recipe && recipe.cookingTime) ? recipe.cookingTime : (meal.cookingTime || Infinity);
        const cps = (recipe && recipe.costPerServing > 0) ? recipe.costPerServing : (meal.costPerServing > 0 ? meal.costPerServing : 0);
        allMeals.push({
          name: meal.name,
          isCustom: true,
          index: index,
          dateAdded: meal.dateAdded || (1000 + index),
          cookTime: ct,
          costPerServing: cps,
          ingredientCount: meal.ingredients.length
        });
      }
    });
  }

  if (currentMealSearch) {
    allMeals = allMeals.filter(m => m.name.toLowerCase().includes(currentMealSearch));
  }

  if (currentMealChip === 'favourites') {
    allMeals = allMeals.filter(m => isMealFavourited(m.name));
  } else if (currentMealChip === 'quick') {
    allMeals = allMeals.filter(m => m.cookTime <= 20 && m.cookTime > 0 && m.cookTime !== Infinity);
  } else if (currentMealChip === 'budget') {
    allMeals = allMeals.filter(m => {
      if (m.costPerServing > 0) return m.costPerServing <= 6;
      const rm = recipes.find(r => r.title === m.name);
      const md = (rm && rm.costPerServing > 0) ? rm : (m.isCustom ? customMeals[m.index] : null);
      return md && md.costPerServing > 0 && md.costPerServing <= 6;
    });
  }

  // Apply sorting
  if (currentMealSort === 'recent') {
    allMeals.sort((a, b) => {
      const aTime = mealLastUsed[a.name] || 0;
      const bTime = mealLastUsed[b.name] || 0;
      if (aTime === 0 && bTime === 0) return a.name.localeCompare(b.name);
      return bTime - aTime;
    });
  } else if (currentMealSort === 'alphabetical') {
    allMeals.sort((a, b) => a.name.localeCompare(b.name));
  } else if (currentMealSort === 'newest') {
    allMeals.sort((a, b) => b.dateAdded - a.dateAdded);
  } else if (currentMealSort === 'oldest') {
    allMeals.sort((a, b) => a.dateAdded - b.dateAdded);
  } else if (currentMealSort === 'quickest') {
    allMeals.sort((a, b) => {
      const at = (a.cookTime && a.cookTime !== Infinity) ? a.cookTime : 99999;
      const bt = (b.cookTime && b.cookTime !== Infinity) ? b.cookTime : 99999;
      if (at === 99999 && bt === 99999) return a.name.localeCompare(b.name);
      return at - bt;
    });
  } else if (currentMealSort === 'cheapest') {
    allMeals.sort((a, b) => {
      const getCost = (m) => {
        if (m.costPerServing > 0) return m.costPerServing;
        const rm = recipes.find(r => r.title === m.name);
        const md = (rm && rm.costPerServing > 0) ? rm : (m.isCustom ? customMeals[m.index] : null);
        if (md && md.costPerServing > 0) return md.costPerServing;
        return Infinity;
      };
      const aCost = getCost(a);
      const bCost = getCost(b);
      if (aCost === Infinity && bCost === Infinity) return a.name.localeCompare(b.name);
      return aCost - bCost;
    });
  } else {
    // Default: favourites first, then alphabetical
    allMeals.sort((a, b) => {
      const aFav = isMealFavourited(a.name);
      const bFav = isMealFavourited(b.name);
      if (aFav && !bFav) return -1;
      if (!aFav && bFav) return 1;
      return a.name.localeCompare(b.name);
    });
  }

  const mealsCountEl = document.getElementById('meals-count');
  if (mealsCountEl) {
    mealsCountEl.textContent = allMeals.length + ' meal' + (allMeals.length !== 1 ? 's' : '');
  }

  const fragment = document.createDocumentFragment();

  allMeals.forEach((meal) => {
    const isFav = isMealFavourited(meal.name);
    const mealCard = document.createElement('div');
    mealCard.className = meal.isCustom ? 'meal-card custom' : 'meal-card';

    const recipeMatch = recipes.find(r => r.title === meal.name);
    let cookTime = meal.cookTime && meal.cookTime !== Infinity ? meal.cookTime : null;
    if (cookTime == null && recipeMatch) cookTime = recipeMatch.cookingTime || null;

    let ingredientCount = (meal.ingredientCount && Number.isFinite(meal.ingredientCount)) ? meal.ingredientCount : 0;
    if (!ingredientCount && recipeMatch && recipeMatch.ingredients) {
      ingredientCount = recipeMatch.ingredients.length;
    }

    let costHtml = '';
    let cps = meal.costPerServing || 0;
    if (!cps && recipeMatch && recipeMatch.costPerServing > 0) cps = recipeMatch.costPerServing;
    if (!cps && meal.isCustom && customMeals[meal.index] && customMeals[meal.index].costPerServing > 0) cps = customMeals[meal.index].costPerServing;
    if (cps > 0) {
      costHtml = '<span style="color:#ddd;margin:0 7px;font-size:3px;line-height:1;">●</span><span style="color:#666;font-weight:600;">$' + cps.toFixed(2) + '</span><span style="color:#aaa;">/srv</span>';
    }

    const cookTimeDisplay = (cookTime != null && cookTime > 0) ? cookTime : '—';
    const clockSvg = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#F7941D" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
    const listSvg = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';

    const ingredientHtml = ingredientCount > 0 ? '<span style="color:#ddd;margin:0 7px;font-size:3px;line-height:1;">●</span><span style="white-space:nowrap;">' + listSvg + ingredientCount + '</span>' : '';

    mealCard.dataset.mealName = meal.name;
    mealCard.dataset.mealIndex = meal.index;
    mealCard.dataset.mealIsCustom = meal.isCustom;
    mealCard.innerHTML = `
      <div class="meal-card-content">
        <h4 class="meal-title-clickable" onclick="openRecipeFromMeal('${meal.name.replace(/'/g, "\\'")}', ${meal.isCustom}, ${meal.index})">${meal.name}</h4>
        <div class="meal-card-meta">
          <span style="white-space:nowrap;">${clockSvg}${cookTimeDisplay}m</span>
          ${ingredientHtml}
          ${costHtml}
        </div>
      </div>
      <span class="meal-fav-heart ${isFav ? 'filled' : 'empty'}" onclick="toggleMealFavourite('${meal.name.replace(/'/g, "\\'")}', event)">
        <svg viewBox="0 0 24 24" width="15" height="15">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
        </svg>
      </span>
    `;
    setupMealCardLongPress(mealCard);
    fragment.appendChild(mealCard);
  });

  mealsGrid.innerHTML = '';
  mealsGrid.appendChild(fragment);
  
  isRenderingMeals = false;
}

window.toggleMealFavourite = toggleMealFavourite;
window.changeMealSort = changeMealSort;
window.filterMealsBySearch = filterMealsBySearch;

// ===== INGREDIENT PRICES DATA STORE =====
let ingredientPrices = JSON.parse(localStorage.getItem('ingredientPrices') || '{}');
let defaultIngredientPrices = {};

function loadDefaultIngredientPrices() {
  return fetch('ingredient_price_defaults.json')
    .then(r => {
      if (!r.ok) throw new Error('Failed to load default prices');
      return r.json();
    })
    .then(data => {
      defaultIngredientPrices = data.prices || data;
      console.log('💰 Default ingredient prices loaded:', Object.keys(defaultIngredientPrices).length, 'items');
      recomputeAllMealCosts();
      if (document.getElementById('meals-section')?.classList.contains('active')) {
        requestAnimationFrame(() => renderMeals());
      }
    })
    .catch(err => {
      console.warn('💰 Could not load default ingredient prices:', err.message);
      defaultIngredientPrices = {};
    });
}

loadDefaultIngredientPrices();

function normalizeKey(key) {
  return key.toLowerCase().trim().replace(/\s+/g, ' ');
}

const UNIT_TO_KG = {
  'g': 0.001, 'gram': 0.001, 'grams': 0.001,
  'kg': 1, 'kilogram': 1, 'kilograms': 1,
  'oz': 0.02835, 'ounce': 0.02835, 'ounces': 0.02835,
  'lb': 0.4536, 'lbs': 0.4536, 'pound': 0.4536, 'pounds': 0.4536
};
const UNIT_TO_L = {
  'ml': 0.001, 'milliliter': 0.001, 'milliliters': 0.001,
  'l': 1, 'liter': 1, 'litre': 1, 'liters': 1, 'litres': 1,
  'cup': 0.24, 'cups': 0.24,
  'tbsp': 0.015, 'tablespoon': 0.015, 'tablespoons': 0.015,
  'tsp': 0.005, 'teaspoon': 0.005, 'teaspoons': 0.005,
  'fl oz': 0.02957, 'fluid ounce': 0.02957, 'fluid ounces': 0.02957
};

function normalizePriceToBase(price, perQuantity, perUnit) {
  const pq = (perQuantity != null && perQuantity > 0) ? perQuantity : 1;
  const u = (perUnit || '').toLowerCase().trim();
  if (UNIT_TO_KG[u]) {
    return { base_unit: 'kg', price_per_base: price / (pq * UNIT_TO_KG[u]) };
  }
  if (UNIT_TO_L[u]) {
    return { base_unit: 'L', price_per_base: price / (pq * UNIT_TO_L[u]) };
  }
  if (u === 'dozen') {
    return { base_unit: 'each', price_per_base: price / (pq * 12) };
  }
  return { base_unit: 'each', price_per_base: price / pq };
}

(function migrateIngredientPrices() {
  let migrated = false;
  for (const k of Object.keys(ingredientPrices)) {
    const rec = ingredientPrices[k];
    if (!rec || rec.price == null) continue;
    if (rec.per_unit === undefined) {
      const oldUnit = (rec.unit || '').trim();
      const gMatch = oldUnit.match(/^(\d+)\s*g$/i);
      const mlMatch = oldUnit.match(/^(\d+)\s*ml$/i);
      if (gMatch) {
        rec.per_quantity = parseInt(gMatch[1]);
        rec.per_unit = 'g';
      } else if (mlMatch) {
        rec.per_quantity = parseInt(mlMatch[1]);
        rec.per_unit = 'ml';
      } else {
        rec.per_quantity = 1;
        rec.per_unit = oldUnit || 'each';
      }
      delete rec.unit;
      delete rec.pack_size;
      migrated = true;
    }
    if (!rec.base_unit) {
      const base = normalizePriceToBase(rec.price, rec.per_quantity, rec.per_unit);
      rec.base_unit = base.base_unit;
      rec.price_per_base = base.price_per_base;
      migrated = true;
    }
  }
  if (migrated) {
    localStorage.setItem('ingredientPrices', JSON.stringify(ingredientPrices));
  }
})();

const categoryFallbackPrices = {
  produce:  { price: 6,    per_quantity: 1, per_unit: 'kg' },
  meat:     { price: 16,   per_quantity: 1, per_unit: 'kg' },
  seafood:  { price: 24,   per_quantity: 1, per_unit: 'kg' },
  dairy:    { price: 9,    per_quantity: 1, per_unit: 'kg' },
  pantry:   { price: 5,    per_quantity: 1, per_unit: 'kg' },
  canned:   { price: 2.5,  per_quantity: 400, per_unit: 'g' },
  sauces:   { price: 8,    per_quantity: 1, per_unit: 'L' },
  spices:   { price: 30,   per_quantity: 1, per_unit: 'kg' },
  bakery:   { price: 4,    per_quantity: 1, per_unit: 'pack' },
  frozen:   { price: 7,    per_quantity: 1, per_unit: 'kg' },
  snacks:   { price: 18,   per_quantity: 1, per_unit: 'kg' }
};

const categoryKeywords = {
  meat: ['chicken','beef','lamb','pork','mince','bacon','ham','sausage','turkey','duck','veal','steak','rump','chuck','thigh','breast','drumstick','wing'],
  seafood: ['salmon','tuna','prawn','shrimp','fish','cod','barramundi','snapper','crab','lobster','mussel','oyster','squid','calamari','scallop','anchovy'],
  dairy: ['milk','cheese','yoghurt','yogurt','butter','cream','cheddar','mozzarella','parmesan','feta','halloumi','ricotta','brie','egg'],
  spices: ['cumin','paprika','turmeric','cinnamon','oregano','thyme','rosemary','nutmeg','cayenne','coriander seed','chilli flakes','chili flakes','curry powder','garam masala','allspice','clove','cardamom','pepper','saffron'],
  sauces: ['sauce','mayonnaise','mustard','ketchup','vinegar','sriracha','hoisin','teriyaki','pesto','salsa','chutney','relish','dressing'],
  canned: ['canned','tinned','can of','beans','chickpea','lentil'],
  bakery: ['bread','tortilla','wrap','pita','naan','roll','bun','croissant','bagel','muffin','loaf'],
  frozen: ['frozen'],
  snacks: ['chips','biscuit','cracker','pretzel','popcorn','crisp'],
  produce: ['lettuce','spinach','kale','cabbage','broccoli','cauliflower','carrot','potato','tomato','onion','garlic','ginger','capsicum','pepper','zucchini','eggplant','mushroom','corn','pea','bean','cucumber','celery','avocado','lemon','lime','orange','apple','banana','mango','pineapple','berry','basil','parsley','mint','coriander','cilantro','chilli','chili','spring onion','asparagus','leek','radish','beetroot','pumpkin','squash'],
  pantry: ['rice','pasta','noodle','flour','sugar','honey','oil','quinoa','oat','couscous','stock','broth','coconut milk','cornstarch','baking','vanilla','cocoa','chocolate','nut','seed','peanut','almond','walnut','cashew']
};

function guessIngredientCategory(key) {
  const k = key.toLowerCase();
  for (const [cat, words] of Object.entries(categoryKeywords)) {
    for (const w of words) {
      if (k === w || k.includes(w)) return cat;
    }
  }
  return 'pantry';
}

function findDefaultPrice(k) {
  if (defaultIngredientPrices[k]) return defaultIngredientPrices[k];

  const variants = [k];
  if (k.endsWith('s')) variants.push(k.slice(0, -1));
  else variants.push(k + 's');
  if (k.endsWith('es')) variants.push(k.slice(0, -2));
  if (k.endsWith('ies')) variants.push(k.slice(0, -3) + 'y');

  for (const v of variants) {
    if (defaultIngredientPrices[v]) return defaultIngredientPrices[v];
  }

  for (const dk of Object.keys(defaultIngredientPrices)) {
    if (k.includes(dk) || dk.includes(k)) return defaultIngredientPrices[dk];
  }
  for (const v of variants) {
    for (const dk of Object.keys(defaultIngredientPrices)) {
      if (v.includes(dk) || dk.includes(v)) return defaultIngredientPrices[dk];
    }
  }
  return null;
}

function parseCompoundUnit(unitStr) {
  if (!unitStr) return { qty: 1, unit: 'each' };
  const m = unitStr.match(/^(\d+(?:\.\d+)?)\s*(g|kg|ml|l|oz|lb)$/i);
  if (m) {
    const u = m[2].toLowerCase();
    return { qty: parseFloat(m[1]), unit: u === 'l' ? 'L' : u };
  }
  const simple = unitStr.toLowerCase().trim();
  if (simple === 'l' || simple === 'litre' || simple === 'liter') return { qty: 1, unit: 'L' };
  if (COUNTABLE_UNITS.has(simple) || ['loaf', 'dozen', 'bunch'].includes(simple)) return { qty: simple === 'dozen' ? 12 : 1, unit: 'each' };
  if (UNIT_TO_KG[simple]) return { qty: 1, unit: simple };
  if (UNIT_TO_L[simple]) return { qty: 1, unit: simple };
  return { qty: 1, unit: simple };
}

function getDefaultIngredientPrice(ingredientKey) {
  const k = normalizeKey(ingredientKey);
  const found = findDefaultPrice(k);
  if (found) {
    let pq = found.per_quantity;
    let pu = found.per_unit;
    if (pq == null || !pu) {
      const parsed = parseCompoundUnit(found.unit);
      pq = pq || parsed.qty;
      pu = pu || parsed.unit;
    }
    pq = pq || 1;
    pu = pu || 'each';
    const base = normalizePriceToBase(found.price, pq, pu);
    return { ingredient_key: k, price: found.price, per_quantity: pq, per_unit: pu, source: 'default', updated_at: null, base_unit: base.base_unit, price_per_base: base.price_per_base };
  }
  const cat = guessIngredientCategory(k);
  const fb = categoryFallbackPrices[cat];
  if (fb) {
    const base = normalizePriceToBase(fb.price, fb.per_quantity, fb.per_unit);
    return { ingredient_key: k, price: fb.price, per_quantity: fb.per_quantity, per_unit: fb.per_unit, source: 'category_fallback', updated_at: null, base_unit: base.base_unit, price_per_base: base.price_per_base };
  }
  return null;
}

function getAllIngredientPrices() {
  return ingredientPrices;
}

function saveIngredientPrices() {
  localStorage.setItem('ingredientPrices', JSON.stringify(ingredientPrices));
}

function addIngredientPrice(ingredientKey, price, perQuantity, perUnit, source) {
  const k = normalizeKey(ingredientKey);
  const pq = (perQuantity != null && perQuantity > 0) ? perQuantity : 1;
  const pu = perUnit || 'each';
  const base = normalizePriceToBase(price, pq, pu);
  ingredientPrices[k] = {
    ingredient_key: k,
    price: price,
    per_quantity: pq,
    per_unit: pu,
    base_unit: base.base_unit,
    price_per_base: base.price_per_base,
    updated_at: Date.now(),
    source: source || 'user'
  };
  saveIngredientPrices();
  return ingredientPrices[k];
}

function updateIngredientPrice(ingredientKey, updates) {
  const k = normalizeKey(ingredientKey);
  if (!ingredientPrices[k]) return null;
  const record = ingredientPrices[k];
  if (updates.price !== undefined) record.price = updates.price;
  if (updates.per_quantity !== undefined) record.per_quantity = updates.per_quantity;
  if (updates.per_unit !== undefined) record.per_unit = updates.per_unit;
  if (updates.source !== undefined) record.source = updates.source;
  const base = normalizePriceToBase(record.price, record.per_quantity, record.per_unit);
  record.base_unit = base.base_unit;
  record.price_per_base = base.price_per_base;
  record.updated_at = Date.now();
  saveIngredientPrices();
  return record;
}

function getIngredientPrice(ingredientKey) {
  const k = normalizeKey(ingredientKey);
  return ingredientPrices[k] || getDefaultIngredientPrice(k);
}

const COUNTABLE_UNITS = new Set([
  '', 'each', 'egg', 'eggs', 'clove', 'cloves', 'can', 'cans',
  'pack', 'packs', 'packet', 'packets', 'piece', 'pieces', 'slice', 'slices',
  'bunch', 'bunches', 'jar', 'jars', 'head', 'heads',
  'stick', 'sticks', 'stalk', 'stalks', 'sprig', 'sprigs',
  'leaf', 'leaves', 'fillet', 'fillets', 'rasher', 'rashers',
  'breast', 'breasts', 'thigh', 'thighs', 'drumstick', 'drumsticks',
  'sheet', 'sheets', 'loaf', 'loaves', 'dozen', 'handful', 'handfuls',
  'pinch', 'pinches', 'dash', 'dashes',
  'bottle', 'bottles', 'bag', 'bags', 'box', 'boxes', 'tube', 'tubes',
  'large', 'small', 'medium', 'whole', 'lg slice', 'thick slice'
]);

const TINY_UNIT_WEIGHT_G = {
  'pinch': 0.3, 'pinches': 0.3,
  'dash': 0.6, 'dashes': 0.6,
  'sprig': 2, 'sprigs': 2,
  'leaf': 0.5, 'leaves': 0.5
};

const ESTIMATED_PIECE_WEIGHT_G = {
  'onion': 150, 'brown onion': 150, 'red onion': 130, 'white onion': 150, 'yellow onion': 150, 'shallot': 30,
  'garlic': 5, 'garlic clove': 5,
  'egg': 60, 'eggs': 60,
  'potato': 200, 'sweet potato': 250,
  'tomato': 150, 'cherry tomato': 15, 'roma tomato': 100,
  'carrot': 80, 'celery': 40, 'zucchini': 200, 'cucumber': 300,
  'capsicum': 170, 'bell pepper': 170,
  'lemon': 80, 'lime': 50, 'orange': 200, 'apple': 180, 'banana': 120,
  'avocado': 170,
  'broccoli': 350, 'cauliflower': 600, 'cabbage': 900, 'lettuce': 300,
  'mushroom': 20,
  'beetroot': 200, 'eggplant': 350, 'pumpkin': 1500, 'squash': 800,
  'corn': 250, 'leek': 200, 'asparagus': 20, 'radish': 15, 'turnip': 200,
  'ginger': 15,
  'chilli': 10, 'chili': 10, 'jalapeno': 15,
  'spring onion': 20, 'green onion': 20, 'scallion': 20,
  'chicken breast': 200, 'chicken thigh': 150, 'chicken drumstick': 130, 'chicken wing': 80,
  'pork chop': 200, 'lamb chop': 120, 'steak': 250, 'sausage': 80,
  'fish fillet': 180, 'salmon fillet': 200, 'fillet': 180,
  'bacon rasher': 30, 'rasher': 30,
  'bread': 500, 'loaf': 500, 'tortilla': 50, 'wrap': 60, 'pita': 80, 'naan': 100,
  'can': 400, 'jar': 400, 'bottle': 500, 'pack': 500, 'packet': 500, 'bag': 500, 'box': 400, 'tube': 100
};

const PACKAGE_KEYWORDS = [
  { pattern: /\bcan(?:s)?\b/i, unit: 'can', grams: 400 },
  { pattern: /\bjar(?:s)?\b/i, unit: 'jar', grams: 400 },
  { pattern: /\bpack(?:et)?(?:s)?\b/i, unit: 'pack', grams: 500 },
  { pattern: /\bbottle(?:s)?\b/i, unit: 'bottle', grams: 500 },
  { pattern: /\bbag(?:s)?\b/i, unit: 'bag', grams: 500 },
  { pattern: /\bbox(?:es)?\b/i, unit: 'box', grams: 400 },
  { pattern: /\btube(?:s)?\b/i, unit: 'tube', grams: 100 },
  { pattern: /\bbunch(?:es)?\b/i, unit: 'bunch', grams: 100 },
  { pattern: /\bhead(?:s)?\b/i, unit: 'head', grams: 400 },
  { pattern: /\bslice(?:s)?\b/i, unit: 'slice', grams: 30 },
  { pattern: /\bloaf\b|\bloaves\b/i, unit: 'loaf', grams: 500 },
  { pattern: /\bclove(?:s)?\b/i, unit: 'clove', grams: 5 },
  { pattern: /\bsprig(?:s)?\b/i, unit: 'sprig', grams: 3 },
  { pattern: /\bstalk(?:s)?\b/i, unit: 'stalk', grams: 40 }
];

function inferPricingUnit(name) {
  if (!name) return null;
  const n = name.toLowerCase().trim();
  for (const pk of PACKAGE_KEYWORDS) {
    if (pk.pattern.test(n)) return { unit: pk.unit, estimatedGrams: pk.grams };
  }
  return null;
}

function getEstimatedPieceWeightG(name) {
  if (!name) return null;
  const n = name.toLowerCase().trim();
  if (ESTIMATED_PIECE_WEIGHT_G[n]) return ESTIMATED_PIECE_WEIGHT_G[n];
  for (const [key, grams] of Object.entries(ESTIMATED_PIECE_WEIGHT_G)) {
    if (n.includes(key) || key.includes(n)) return grams;
  }
  return null;
}

function convertToUnit(qty, fromUnit, toUnit) {
  const from = (fromUnit || '').toLowerCase().trim();
  const to = (toUnit || '').toLowerCase().trim();
  if (from === to) return qty;
  const fromKg = UNIT_TO_KG[from];
  const toKg = UNIT_TO_KG[to];
  if (fromKg && toKg) return qty * (fromKg / toKg);
  const fromL = UNIT_TO_L[from];
  const toL = UNIT_TO_L[to];
  if (fromL && toL) return qty * (fromL / toL);
  if (COUNTABLE_UNITS.has(from) && COUNTABLE_UNITS.has(to)) return qty;
  return null;
}

function computeIngredientCost(ing, priceRecord) {
  const price = priceRecord.price;
  const perQty = (priceRecord.per_quantity != null && priceRecord.per_quantity > 0) ? priceRecord.per_quantity : 1;
  const perUnit = priceRecord.per_unit || 'each';
  const ingQty = (ing.quantity != null && ing.quantity > 0) ? ing.quantity : 1;
  const ingUnit = (ing.unit || '').toLowerCase().trim();
  const ingName = (ing.name || '').toLowerCase().trim();

  const directConverted = convertToUnit(ingQty, ingUnit, perUnit);
  if (directConverted !== null) {
    return { cost: (directConverted / perQty) * price, status: 'priced_exact' };
  }

  const isIngCountable = COUNTABLE_UNITS.has(ingUnit);
  const isPriceWeight = !!UNIT_TO_KG[perUnit];
  const isPriceVolume = !!UNIT_TO_L[perUnit];

  if (isIngCountable && isPriceWeight) {
    let estGrams = null;
    if (TINY_UNIT_WEIGHT_G[ingUnit]) {
      estGrams = TINY_UNIT_WEIGHT_G[ingUnit];
    }
    if (!estGrams) {
      const pkgInfo = inferPricingUnit(ingName);
      if (pkgInfo && pkgInfo.estimatedGrams) {
        estGrams = pkgInfo.estimatedGrams;
      }
    }
    if (!estGrams) {
      estGrams = getEstimatedPieceWeightG(ingName);
    }
    if (!estGrams && ingUnit) {
      estGrams = ESTIMATED_PIECE_WEIGHT_G[ingUnit];
    }
    if (estGrams) {
      const convertedG = ingQty * estGrams;
      const convertedInPriceUnit = convertToUnit(convertedG, 'g', perUnit);
      if (convertedInPriceUnit !== null) {
        return { cost: (convertedInPriceUnit / perQty) * price, status: 'priced_inferred' };
      }
    }
  }

  if (isIngCountable) {
    const cat = guessIngredientCategory(ingName);
    const fb = categoryFallbackPrices[cat];
    if (fb) {
      const fbConverted = convertToUnit(ingQty, ingUnit || 'each', fb.per_unit);
      if (fbConverted !== null) {
        return { cost: (fbConverted / fb.per_quantity) * fb.price, status: 'priced_fallback' };
      }
      const fbEstG = getEstimatedPieceWeightG(ingName) || 150;
      if (UNIT_TO_KG[fb.per_unit]) {
        const fbConvertedG = convertToUnit(ingQty * fbEstG, 'g', fb.per_unit);
        if (fbConvertedG !== null) {
          return { cost: (fbConvertedG / fb.per_quantity) * fb.price, status: 'priced_fallback' };
        }
      }
    }
  }

  const isIngWeight = !!UNIT_TO_KG[ingUnit];
  const isIngVolume = !!UNIT_TO_L[ingUnit];
  if (isIngVolume && isPriceWeight) {
    const ingMl = ingQty * (UNIT_TO_L[ingUnit] || 0) * 1000;
    const ingKg = ingMl / 1000;
    const priceKg = perQty * (UNIT_TO_KG[perUnit] || 1);
    if (priceKg > 0) {
      return { cost: (ingKg / priceKg) * price, status: 'priced_inferred' };
    }
  }
  if (isIngWeight && isPriceVolume) {
    const ingG = ingQty * (UNIT_TO_KG[ingUnit] || 0) * 1000;
    const ingL = ingG / 1000;
    const priceL = perQty * (UNIT_TO_L[perUnit] || 1);
    if (priceL > 0) {
      return { cost: (ingL / priceL) * price, status: 'priced_inferred' };
    }
  }

  const FRESH_HERBS = new Set([
    'basil','parsley','coriander','cilantro','mint','dill','chives','tarragon',
    'thyme','rosemary','sage','oregano','fresh herbs','fresh basil','fresh parsley',
    'fresh coriander','fresh cilantro','fresh mint','fresh dill','fresh chives',
    'fresh tarragon','fresh thyme','fresh rosemary','fresh sage','fresh oregano',
    'flat leaf parsley','flat-leaf parsley','curly parsley','thai basil','sweet basil',
    'spring onion','green onion','scallion','spring onions','green onions','scallions'
  ]);
  if (perUnit === 'bunch' && !isIngCountable) {
    const isHerb = FRESH_HERBS.has(ingName) || /\bfresh\b/.test(ingName) ||
      [...FRESH_HERBS].some(h => ingName.includes(h));
    if (isHerb) {
      const HERB_BUNCH_FRACTIONS = {
        'cup': 0.5, 'cups': 0.5,
        'tbsp': 0.1, 'tablespoon': 0.1, 'tablespoons': 0.1,
        'tsp': 0.05, 'teaspoon': 0.05, 'teaspoons': 0.05,
        'handful': 0.3, 'small handful': 0.2, 'large handful': 0.5,
        'sprig': 0.1, 'sprigs': 0.1,
        'leaf': 0.05, 'leaves': 0.1,
        'stalk': 0.15, 'stalks': 0.15, 'stem': 0.15, 'stems': 0.15,
        'g': null, 'kg': null, 'ml': null, 'l': null
      };
      const fraction = HERB_BUNCH_FRACTIONS[ingUnit];
      if (fraction !== undefined && fraction !== null) {
        const bunchFraction = ingQty * fraction;
        return { cost: (bunchFraction / perQty) * price, status: 'priced_inferred' };
      }
      if (UNIT_TO_KG[ingUnit]) {
        const ingG = ingQty * (UNIT_TO_KG[ingUnit] || 0) * 1000;
        const bunchG = 30;
        const bunchFraction = ingG / bunchG;
        return { cost: (bunchFraction / perQty) * price, status: 'priced_inferred' };
      }
      if (UNIT_TO_L[ingUnit]) {
        const ingMl = ingQty * (UNIT_TO_L[ingUnit] || 0) * 1000;
        const bunchMl = 60;
        const bunchFraction = ingMl / bunchMl;
        return { cost: (bunchFraction / perQty) * price, status: 'priced_inferred' };
      }
      return { cost: (ingQty * 0.25 / perQty) * price, status: 'priced_inferred' };
    }
  }

  return { cost: null, status: 'unpriced' };
}

const COST_EXCLUDED_EXACT = new Set([
  'salt','sea salt','kosher salt','table salt','pepper','black pepper','white pepper',
  'cracked pepper','pepper to taste','salt to taste','seasoning','mixed seasoning',
  'all purpose seasoning','italian seasoning','herb mix','spice mix','cajun seasoning',
  'taco seasoning','stock powder','bouillon powder','stock cube','stock cubes','vegeta',
  'msg','bicarbonate soda','baking soda','baking powder','yeast','gelatin','cornflour',
  'cornstarch','arrowroot','xanthan gum',
  'paprika','smoked paprika','sweet paprika','hot paprika','cumin','ground cumin',
  'coriander powder','ground coriander','turmeric','curry powder','garam masala',
  'chilli powder','chili powder','chilli flakes','chili flakes','red pepper flakes',
  'oregano dried','thyme dried','rosemary dried','basil dried','parsley dried',
  'bay leaf','bay leaves','nutmeg','cinnamon','five spice','sumac','zaatar','za\'atar',
  'cardamom','cloves','fennel seeds','mustard seeds','sesame seeds','poppy seeds',
  'vanilla extract','vanilla essence','food colouring','cocoa powder','icing sugar',
  'dusting sugar',
  'water','hot water','warm water','cold water','boiling water','ice','ice water',
  'water as needed','pasta water','pasta cooking water','cooking water','reserved pasta water',
  'starchy water','starch water','reserved water','cooking liquid','braising liquid',
  'poaching liquid','blanching water',
  'flour for dusting','extra flour for dusting','flour for rolling',
  'oil for deep frying','oil for frying',
  'parchment paper','aluminium foil','aluminum foil','cling wrap','plastic wrap',
  'toothpicks','kitchen twine','butchers twine','skewers',
  'to serve','for serving','to garnish','garnish','optional garnish'
]);

const COST_EXCLUDED_PATTERNS = [
  /^oil\s+(?:for|as)\s+frying/i, /^extra\s+oil\s+for\s+frying/i,
  /^spray\s+oil$/i, /^cooking\s+spray$/i, /^non[\s-]?stick\s+spray$/i, /^oil\s+as\s+needed$/i,
  /^butter\s+for\s+greasing$/i, /^extra\s+butter\s+for\s+greasing$/i,
  /^fresh\s+herbs?\s+to\s+serve$/i, /^extra\s+herbs?\s+to\s+serve$/i,
  /^extra\s+\w+\s+to\s+serve$/i, /^\w+\s+wedges?\s+to\s+serve$/i,
  /^chilli\s+flakes?\s+to\s+serve$/i,
  /\b(pasta|cooking|reserved|starchy|poaching|blanching|braising)\s+water\b/i,
  /\bcooking\s+liquid\b/i,
  /^flour\s+(for|to)\s+(dust|roll)/i,
  /^pinch\s+(of\s+)?/i, /^small\s+pinch/i,
  /^dash\s+(of\s+)?/i, /^splash\s+(of\s+)?/i, /^drizzle\s+(of\s+)?/i,
  /\bto\s+serve$/i, /\bfor\s+serving$/i, /\bto\s+garnish$/i,
  /\bin\s+small\s+amounts?$/i, /\bdusting$/i
];

const _userCostExclusions = new Set(JSON.parse(localStorage.getItem('userCostExclusions') || '[]'));

function _saveUserCostExclusions() {
  localStorage.setItem('userCostExclusions', JSON.stringify([..._userCostExclusions]));
}

function addUserCostExclusion(name) {
  if (!name) return;
  const n = name.toLowerCase().trim().replace(/[,\.]+$/, '').trim();
  _userCostExclusions.add(n);
  _saveUserCostExclusions();
}

function removeUserCostExclusion(name) {
  if (!name) return;
  const n = name.toLowerCase().trim().replace(/[,\.]+$/, '').trim();
  _userCostExclusions.delete(n);
  _saveUserCostExclusions();
}

function isCostExcluded(name) {
  if (!name) return false;
  const n = name.toLowerCase().trim()
    .replace(/[,\.]+$/, '').trim();
  if (COST_EXCLUDED_EXACT.has(n)) return true;
  if (_userCostExclusions.has(n)) return true;
  for (const rx of COST_EXCLUDED_PATTERNS) {
    if (rx.test(n)) return true;
  }
  return false;
}

function calculateMealCost(meal) {
  const ingredients = meal.ingredients || [];
  const servings = meal.servings || meal.defaultServings || 2;
  let totalCost = 0;
  let pricedCount = 0;
  const totalCount = ingredients.length;
  const ingredientStatuses = [];

  for (const ing of ingredients) {
    if (isCostExcluded(ing.name)) {
      ingredientStatuses.push({ name: ing.name, key: '', status: 'excluded', cost: 0 });
      pricedCount++;
      continue;
    }
    const key = ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim());
    const priceRecord = getIngredientPrice(key);

    if (!priceRecord) {
      ingredientStatuses.push({ name: ing.name, key, status: 'unpriced', cost: null });
      continue;
    }

    const result = computeIngredientCost(ing, priceRecord);
    let ingCost = null;
    let ingStatus = result.status;

    if (result.cost !== null && result.cost >= 0) {
      ingCost = result.cost;
    } else {
      const ingQty = (ing.quantity != null && ing.quantity > 0) ? ing.quantity : 1;
      const ingUnit = (ing.unit || '').toLowerCase().trim();
      const fallback = _estimateCostSimple(ingQty, ingUnit, priceRecord.price, priceRecord.per_quantity || 1, priceRecord.per_unit || 'each');
      if (fallback !== null && fallback >= 0) {
        ingCost = fallback;
        ingStatus = 'priced_inferred';
      }
    }

    if (ingCost !== null && ingCost >= 0) {
      totalCost += ingCost;
      pricedCount++;
      ingredientStatuses.push({ name: ing.name, key, status: ingStatus, cost: ingCost });
    } else {
      ingredientStatuses.push({ name: ing.name, key, status: 'unpriced', cost: null });
    }
  }

  return {
    estimated_total_cost: totalCost,
    estimated_cost_per_serving: totalCount > 0 ? totalCost / servings : 0,
    _servings_used: servings,
    priced_ingredients_count: pricedCount,
    total_ingredients_count: totalCount,
    ingredient_statuses: ingredientStatuses
  };
}

function updateMealCost(meal) {
  if (meal && meal.ingredients && meal.ingredients.length > 0) {
    const cost = calculateMealCost(meal);
    meal.totalMealCost = cost.estimated_total_cost;
    meal.costPerServing = cost.estimated_cost_per_serving;
  } else {
    meal.totalMealCost = 0;
    meal.costPerServing = 0;
  }
  return meal;
}

function getIngredientCostStatuses(meal) {
  if (!meal || !meal.ingredients || meal.ingredients.length === 0) return [];
  const statuses = [];
  for (const ing of meal.ingredients) {
    if (isCostExcluded(ing.name)) {
      statuses.push({ name: ing.name, status: 'excluded', cost: 0 });
      continue;
    }
    const key = ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim());
    const priceRecord = getIngredientPrice(key);
    if (!priceRecord) {
      statuses.push({ name: ing.name, status: 'unpriced', cost: null });
      continue;
    }
    const result = computeIngredientCost(ing, priceRecord);
    let ingCost = null;
    let ingStatus = result.status;
    if (result.cost !== null && result.cost >= 0) {
      ingCost = result.cost;
    } else {
      const ingQty = (ing.quantity != null && ing.quantity > 0) ? ing.quantity : 1;
      const ingUnit = (ing.unit || '').toLowerCase().trim();
      const fallback = _estimateCostSimple(ingQty, ingUnit, priceRecord.price, priceRecord.per_quantity || 1, priceRecord.per_unit || 'each');
      if (fallback !== null && fallback >= 0) {
        ingCost = fallback;
        ingStatus = 'priced_inferred';
      }
    }
    statuses.push({ name: ing.name, status: ingCost !== null ? ingStatus : 'unpriced', cost: ingCost });
  }
  return statuses;
}

window.updateMealCost = updateMealCost;
window.getDefaultIngredientPrice = getDefaultIngredientPrice;
window.getAllIngredientPrices = getAllIngredientPrices;
window.calculateMealCost = calculateMealCost;
window.addIngredientPrice = addIngredientPrice;
window.updateIngredientPrice = updateIngredientPrice;
window.getIngredientPrice = getIngredientPrice;

function _estimateCostSimple(ingQty, ingUnit, price, perQty, perUnit) {
  const from = (ingUnit || '').toLowerCase().trim();
  const to = (perUnit || '').toLowerCase().trim();
  if (!price || price <= 0) return null;
  const pq = perQty > 0 ? perQty : 1;

  const direct = convertToUnit(ingQty, from, to);
  if (direct !== null) return (direct / pq) * price;

  const fromKg = UNIT_TO_KG[from];
  const toKg = UNIT_TO_KG[to];
  const fromL = UNIT_TO_L[from];
  const toL = UNIT_TO_L[to];

  if (fromL && toKg) {
    const ml = ingQty * fromL * 1000;
    const kg = ml / 1000;
    return (kg / (pq * (toKg || 1))) * price;
  }
  if (fromKg && toL) {
    const g = ingQty * fromKg * 1000;
    const l = g / 1000;
    return (l / (pq * (toL || 1))) * price;
  }

  if (COUNTABLE_UNITS.has(from) && toKg) {
    const tinyG = TINY_UNIT_WEIGHT_G[from];
    if (tinyG) {
      const kg = (ingQty * tinyG) / 1000;
      return (kg / (pq * toKg)) * price;
    }
    const estG = 150;
    const kg = (ingQty * estG) / 1000;
    return (kg / (pq * toKg)) * price;
  }

  if (COUNTABLE_UNITS.has(from) && COUNTABLE_UNITS.has(to)) {
    return (ingQty / pq) * price;
  }

  return null;
}

// ===== MEAL CONTEXT MENU (long-press / right-click) =====
let contextMenuMeal = null;

function setupMealCardLongPress(card) {
  let longPressTimer = null;
  let didLongPress = false;
  let startX = 0;
  let startY = 0;

  card.addEventListener('touchstart', function(e) {
    didLongPress = false;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    longPressTimer = setTimeout(() => {
      didLongPress = true;
      e.preventDefault();
      openMealContextMenu(card, e.touches[0].clientX, e.touches[0].clientY);
    }, 500);
  }, { passive: false });

  card.addEventListener('touchmove', function(e) {
    if (longPressTimer) {
      const dx = Math.abs(e.touches[0].clientX - startX);
      const dy = Math.abs(e.touches[0].clientY - startY);
      if (dx > 10 || dy > 10) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    }
  }, { passive: true });

  card.addEventListener('touchend', function(e) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
    if (didLongPress) {
      e.preventDefault();
      didLongPress = false;
    }
  });

  card.addEventListener('contextmenu', function(e) {
    e.preventDefault();
    openMealContextMenu(card, e.clientX, e.clientY);
  });
}

function openMealContextMenu(card, x, y) {
  contextMenuMeal = {
    name: card.dataset.mealName,
    index: parseInt(card.dataset.mealIndex),
    isCustom: card.dataset.mealIsCustom === 'true'
  };

  const menu = document.getElementById('meal-context-menu');
  const overlay = document.getElementById('meal-context-overlay');
  if (!menu || !overlay) return;

  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  overlay.classList.add('active');
  menu.classList.add('active');

  requestAnimationFrame(() => {
    const rect = menu.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const menuW = rect.width;
    const menuH = rect.height;
    let left = x - menuW;
    let top = y - menuH;
    if (left < 10) left = 10;
    if (left + menuW > vw - 10) left = vw - menuW - 10;
    if (top < 80) top = y + 10;
    if (top + menuH > vh - 10) top = vh - menuH - 10;
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  });
}

function closeMealContextMenu() {
  const menu = document.getElementById('meal-context-menu');
  const overlay = document.getElementById('meal-context-overlay');
  if (menu) menu.classList.remove('active');
  if (overlay) overlay.classList.remove('active');
  contextMenuMeal = null;
}

function contextAddToPlanner() {
  if (!contextMenuMeal) return;
  const savedMeal = { ...contextMenuMeal };
  closeMealContextMenu();
  contextMenuMeal = savedMeal;
  const picker = document.getElementById('planner-day-picker');
  const pickerOverlay = document.getElementById('planner-day-picker-overlay');
  const daysContainer = document.getElementById('planner-day-picker-days');
  if (picker && pickerOverlay && daysContainer) {
    const orderedDays = getOrderedDayNames();
    daysContainer.innerHTML = orderedDays.map((day, i) =>
      `<div class="meal-context-separator"></div><div class="meal-context-item" onclick="addMealToPlannerDay(${i})"><span>${day}</span></div>`
    ).join('');
    const pw = 200;
    const ph = 380;
    picker.style.left = Math.round((window.innerWidth - pw) / 2) + 'px';
    picker.style.top = Math.round((window.innerHeight - ph) / 2) + 'px';
    pickerOverlay.classList.add('active');
    picker.classList.add('active');
  }
}

function closePlannerDayPicker() {
  const picker = document.getElementById('planner-day-picker');
  const pickerOverlay = document.getElementById('planner-day-picker-overlay');
  if (picker) picker.classList.remove('active');
  if (pickerOverlay) pickerOverlay.classList.remove('active');
  contextMenuMeal = null;
}

function addMealToPlannerDay(dayIndex) {
  if (!contextMenuMeal) return;
  const mealName = contextMenuMeal.name;
  if (!lastGeneratedMeals || lastGeneratedMeals.length === 0) {
    lastGeneratedMeals = [null, null, null, null, null, null, null];
    lastGenerationTitle = 'My Meal Plan';
    lastGenerationType = 'week';
  }
  while (lastGeneratedMeals.length < 7) {
    lastGeneratedMeals.push(null);
  }
  lastGeneratedMeals[dayIndex] = mealName;
  displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
  saveGeneratedMealPlan(lastGeneratedMeals, lastGenerationTitle);
  closePlannerDayPicker();
  contextMenuMeal = null;
  showPlannerToast(mealName + ' added to ' + getDayName(dayIndex));
}

function showPlannerToast(message) {
  const existing = document.getElementById('planner-toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = 'planner-toast';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#4CAF50');
  svg.setAttribute('stroke-width', '2.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.style.flexShrink = '0';
  const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  polyline.setAttribute('points', '20 6 9 17 4 12');
  svg.appendChild(polyline);
  const span = document.createElement('span');
  span.textContent = message;
  toast.appendChild(svg);
  toast.appendChild(span);
  toast.style.cssText = 'position:fixed;bottom:90px;left:50%;transform:translateX(-50%) translateY(10px);background:#fff;color:#4CAF50;padding:9px 18px;border-radius:6px;border:1.5px solid #4CAF50;font-family:Quicksand,sans-serif;font-size:13px;font-weight:600;z-index:99999;opacity:0;transition:opacity 0.3s ease,transform 0.3s ease;white-space:nowrap;display:flex;align-items:center;gap:7px;box-shadow:0 2px 10px rgba(0,0,0,0.08);pointer-events:none;';
  document.body.appendChild(toast);
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(0)';
  });
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%) translateY(10px)';
    setTimeout(() => toast.remove(), 300);
  }, 1500);
}

function contextRenameMeal() {
  if (!contextMenuMeal) return;
  const { name, index, isCustom } = contextMenuMeal;
  closeMealContextMenu();
  const newName = prompt('Rename meal:', name);
  if (!newName || newName.trim() === '' || newName.trim() === name) return;
  const trimmed = newName.trim();
  if (isCustom && customMeals[index]) {
    const oldName = customMeals[index].name;
    customMeals[index].name = trimmed;
    const recipe = recipes.find(r => r.title === oldName);
    if (recipe) recipe.title = trimmed;
    if (mealFavourites[oldName]) {
      mealFavourites[trimmed] = true;
      delete mealFavourites[oldName];
      saveMealFavourites();
    }
  } else if (!isCustom && meals[index]) {
    const oldName = meals[index];
    meals[index] = trimmed;
    const recipe = recipes.find(r => r.title === oldName);
    if (recipe) recipe.title = trimmed;
    if (mealFavourites[oldName]) {
      mealFavourites[trimmed] = true;
      delete mealFavourites[oldName];
      saveMealFavourites();
    }
  }
  for (let i = 0; i < customMealPlan.length; i++) {
    if (customMealPlan[i] === name) {
      customMealPlan[i] = trimmed;
    }
  }
  localStorage.setItem('customMealPlan', JSON.stringify(customMealPlan));
  renderMeals();
  saveData();
}

function contextDeleteMeal() {
  if (!contextMenuMeal) return;
  const { index, isCustom } = contextMenuMeal;
  closeMealContextMenu();
  deleteMeal(index, isCustom);
}

window.closeMealContextMenu = closeMealContextMenu;
window.contextAddToPlanner = contextAddToPlanner;
window.contextRenameMeal = contextRenameMeal;
window.contextDeleteMeal = contextDeleteMeal;
window.closePlannerDayPicker = closePlannerDayPicker;
window.addMealToPlannerDay = addMealToPlannerDay;

// ===== MEAL NAME EDITING =====
function startEditRecipeTitle() {
  if (!currentRecipe) return;
  
  const titleElement = document.getElementById('recipe-title');
  const titleRow = document.getElementById('recipe-title-row');
  const editIcon = titleRow.querySelector('.recipe-title-edit-icon');
  const oldName = currentRecipe.title;
  
  // Create input field
  const input = document.createElement('input');
  input.type = 'text';
  input.value = oldName;
  input.className = 'recipe-title-edit-input';
  input.maxLength = 50;
  
  // Hide title and edit icon, show input
  titleElement.style.display = 'none';
  editIcon.style.display = 'none';
  titleRow.insertBefore(input, titleElement);
  input.focus();
  input.select();
  
  // Handle save on blur or enter
  const saveName = () => {
    const newName = input.value.trim();
    if (newName && newName !== oldName) {
      renameRecipe(oldName, newName);
    }
    // Restore title display
    titleElement.style.display = '';
    editIcon.style.display = '';
    input.remove();
  };
  
  input.addEventListener('blur', saveName);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      input.blur();
    } else if (e.key === 'Escape') {
      titleElement.style.display = '';
      editIcon.style.display = '';
      input.remove();
    }
  });
}

function renameRecipe(oldName, newName) {
  // Check if new name already exists
  const existsInMeals = meals.includes(newName);
  const existsInCustom = customMeals.some(m => m.name === newName);
  const existsInRecipes = recipes.some(r => r.title === newName);
  
  if (existsInMeals || existsInCustom || existsInRecipes) {
    alert('A meal with this name already exists.');
    return;
  }
  
  // Update the recipe
  if (currentRecipe) {
    currentRecipe.title = newName;
    document.getElementById('recipe-title').textContent = newName;
  }
  
  // Update custom meal if this is a custom meal
  const customMealIndex = customMeals.findIndex(m => m.name === oldName);
  if (customMealIndex !== -1) {
    customMeals[customMealIndex].name = newName;
  }
  
  // Update preset meals array
  const presetIndex = meals.indexOf(oldName);
  if (presetIndex !== -1) {
    meals[presetIndex] = newName;
  }
  
  // Update favourites
  if (mealFavourites[oldName]) {
    mealFavourites[newName] = mealFavourites[oldName];
    delete mealFavourites[oldName];
    saveMealFavourites();
  }
  
  // Update recipe in recipes array
  const recipe = recipes.find(r => r.title === oldName);
  if (recipe) {
    recipe.title = newName;
  }
  
  saveRecipes();
  saveData();
  renderMeals();
}

window.startEditRecipeTitle = startEditRecipeTitle;
window.renameRecipe = renameRecipe;

// ===== MEAL GENERATOR FUNCTIONS =====
function addMealIngredientsToGrocery(selectedMeals, excludePantryItems = false) {
  console.log('🛒 Starting addMealIngredientsToGrocery with grocery list length:', groceryList.length);
  console.log('🛒 Current itemQuantities:', Object.keys(itemQuantities).length, 'items');
  console.log('🛒 Exclude pantry items:', excludePantryItems);
  
  // Ensure clean state if grocery list was recently cleared
  if (!Array.isArray(groceryList)) {
    groceryList = [];
  }
  if (!itemQuantities || typeof itemQuantities !== 'object') {
    itemQuantities = {};
  }
  
  // Ensure clean state for fresh grocery generation
  console.log('🛒 Current state - groceryList:', groceryList.length, 'itemQuantities:', Object.keys(itemQuantities).length);
  
  selectedMeals.forEach(meal => {
    if (!meals.includes(meal) && !customMeals.some(m => m.name === meal)) {
      meals.push(meal);
    }
  });

  // Create a map to count ingredient occurrences across all meals
  const ingredientCounts = {};
  let excludedCount = 0; // Track how many items were excluded
  
  selectedMeals.forEach(meal => {
    let ingredients = [];
    let mealId = null;
    let mealIsCustom = false;

    if (presetMeals[meal]) {
      ingredients = presetMeals[meal];
      mealId = meal; // Use meal name as ID for preset meals
      mealIsCustom = false;
    } else {
      const customMealIndex = customMeals.findIndex(m => m.name === meal);
      const customMeal = customMealIndex >= 0 ? customMeals[customMealIndex] : null;
      if (customMeal) {
        ingredients = customMeal.ingredients;
        mealId = customMealIndex; // Use index as ID for custom meals
        mealIsCustom = true;
      }
    }

    ingredients.forEach(ingredient => {
      // Handle both string ingredients (presetMeals) and object ingredients (customMeals)
      let ingredientName = '';
      let ingredientQty = '';
      let ingredientUnit = '';
      let ingredientAisle = '';
      
      if (typeof ingredient === 'string') {
        const parsed = parseIngredientString(ingredient.trim());
        ingredientName = parsed.name;
        ingredientQty = parsed.quantity;
        ingredientUnit = parsed.unit;
      } else if (ingredient && typeof ingredient === 'object' && ingredient.name) {
        ingredientName = ingredient.name.trim();
        ingredientQty = ingredient.quantity || '';
        ingredientUnit = ingredient.unit || '';
        ingredientAisle = ingredient.aisle || '';
      } else {
        return; // Skip invalid ingredients
      }
      
      if (!ingredientName) return;
      
      // Check if this is a common pantry item and should be excluded
      if (excludePantryItems && shouldExcludePantryItem(ingredientName)) {
        console.log('🛒 Excluding pantry item:', ingredientName);
        excludedCount++;
        // Track the excluded item for review UI
        const normalizedName = normalizeIngredientName(ingredientName).groceryName;
        if (!lastExcludedItems.some(item => item.name.toLowerCase() === normalizedName.toLowerCase())) {
          lastExcludedItems.push({ name: normalizedName, originalName: ingredientName });
        }
        return; // Skip this ingredient
      }
      
      // Normalize ingredient name and extract any embedded quantity
      const { groceryName, extractedQuantity, extractedUnit, specialQuantityText } = normalizeIngredientName(ingredientName);
      const ingredientKey = groceryName.toLowerCase();
      
      // Skip process water ingredients (pasta water, cooking water, etc.)
      if (isProcessWater(ingredientName) || isProcessWater(groceryName)) {
        console.log(`🚿 Skipping process water ingredient: "${ingredientName}"`);
        return;
      }
      
      // Parse quantity - priority: explicit qty/unit fields > extracted from name > default
      let parsedQty = parseFloat(ingredientQty) || 0;
      let parsedUnit = ingredientUnit || '';
      let qtyWasExplicit = parsedQty > 0;
      
      // If explicit fields are empty/default, use extracted values from ingredient name
      if ((!parsedQty || parsedQty === 0) && extractedQuantity !== null) {
        parsedQty = extractedQuantity;
        parsedUnit = extractedUnit || '';
        qtyWasExplicit = true;
      }
      
      // If we have an explicit qty but NO unit, and the name contained an embedded quantity+unit,
      // prefer the extracted values (handles corrupted data from old mixed-fraction parsing bug
      // where "1 ½ cups rice" was stored as qty=1, unit="", name="½ cups rice")
      if (parsedQty > 0 && !parsedUnit && extractedQuantity !== null && extractedUnit) {
        parsedQty = parsedQty + extractedQuantity;
        parsedUnit = extractedUnit;
      }
      
      // Use centralized helper to check if item shouldn't get "1 piece" default
      const isPantryNoPiece = isPantryNoPieceItem(groceryName);
      
      // For pantry items without any unit, skip adding "1 piece"
      const hasValidUnit = parsedUnit && parsedUnit !== '';
      const hasValidQty = parsedQty && parsedQty > 0;
      
      // If special quantity text exists (to taste, as needed, etc.), use it instead of numeric quantity
      if (specialQuantityText && !hasValidQty) {
        parsedQty = 0;
        parsedUnit = specialQuantityText;
      } else if (!hasValidQty) {
        // Default to quantity 1 for items without explicit quantity
        // But pantry items (seasonings, etc.) get NO quantity, not "1 piece"
        if (isPantryNoPiece) {
          parsedQty = 0;
          parsedUnit = '';
        } else {
          parsedQty = 1;
        }
      }
      if (!parsedUnit) parsedUnit = '';
      
      if (isPantryNoPiece && !hasValidUnit) {
        parsedQty = 0;
        parsedUnit = specialQuantityText || '';
      }
      
      if (parsedUnit && !ingredientUnit) {
        ingredientUnit = parsedUnit;
        ingredientQty = parsedQty;
      }
      
      const qtyToAdd = parsedQty;
      
      let normalizedUnit;
      const isStaple = isPantryStaple(groceryName);
      if (isPantryNoPiece && !hasValidUnit) {
        normalizedUnit = '';
      } else if (parsedUnit) {
        normalizedUnit = normalizeUnitName(parsedUnit);
      } else {
        normalizedUnit = '';
      }
      
      if (!ingredientCounts[ingredientKey]) {
        ingredientCounts[ingredientKey] = {
          name: groceryName,
          count: 0,
          quantitiesByUnit: {},
          aisle: ingredientAisle,
          sourceMeals: [],
          isPantryStaple: isStaple
        };
      } else if (ingredientAisle && !ingredientCounts[ingredientKey].aisle) {
        ingredientCounts[ingredientKey].aisle = ingredientAisle;
      }
      ingredientCounts[ingredientKey].count++;
      
      // Add quantity to the correct unit bucket (sum same units, track different units separately)
      if (!ingredientCounts[ingredientKey].quantitiesByUnit[normalizedUnit]) {
        ingredientCounts[ingredientKey].quantitiesByUnit[normalizedUnit] = 0;
      }
      ingredientCounts[ingredientKey].quantitiesByUnit[normalizedUnit] += qtyToAdd;
      
      // Track source meal - avoid duplicates
      if (mealId !== null) {
        const sourceExists = ingredientCounts[ingredientKey].sourceMeals.some(
          s => s.name === meal && s.isCustom === mealIsCustom
        );
        if (!sourceExists) {
          ingredientCounts[ingredientKey].sourceMeals.push({
            id: mealId,
            name: meal,
            isCustom: mealIsCustom
          });
        }
      }
    });
  });

  // Ensure itemSources exists
  if (!itemSources || typeof itemSources !== 'object') {
    itemSources = {};
  }

  Object.values(ingredientCounts).forEach(({name, count, quantitiesByUnit, aisle, sourceMeals, isPantryStaple: isStaple}) => {
    // name is already normalized groceryName from earlier - don't double-normalize
    // Just use it directly as the key
    const normalizedKey = name.toLowerCase();
    const groceryName = name;
    
    // Convert quantitiesByUnit object to array format
    // Filter out entries with value 0 or empty units (pantry items with no quantity)
    const specialTexts = ['as needed', 'optional', 'for garnish'];
    const quantityArray = Object.entries(quantitiesByUnit)
      .map(([unit, value]) => ({ value, unit }))
      .filter(q => {
        // "to taste" should show blank - filter it out
        if (q.unit && q.unit.toLowerCase() === 'to taste') return false;
        // Keep special quantity texts even with value 0
        if (q.unit && specialTexts.includes(q.unit.toLowerCase())) return true;
        // Filter out zero-value entries with empty or no unit
        if (q.value <= 0 && (!q.unit || q.unit === '')) return false;
        // Keep valid numeric quantities
        return q.value > 0;
      });
    
    if (isStaple) {
      const anyLarge = Object.entries(quantitiesByUnit).some(([unit, value]) =>
        isPantryStapleLargeQuantity(value, unit)
      );
      if (!anyLarge) {
        quantityArray.length = 0;
      } else {
        for (let i = quantityArray.length - 1; i >= 0; i--) {
          if (!isPantryStapleLargeQuantity(quantityArray[i].value, quantityArray[i].unit)) {
            quantityArray.splice(i, 1);
          }
        }
      }
    }
    
    // WHOLE-FRUIT PRIORITY: For items like lemon, lime, orange — if we have "piece" quantities,
    // drop volume measurements (tbsp, tsp, ml) since whole fruit covers juice/zest needs
    const wholeFruitItems = ['lemon', 'lime', 'orange', 'grapefruit'];
    const volumeUnits = new Set(['tbsp', 'tsp', 'ml', 'l', 'cup', 'cups', 'tablespoon', 'tablespoons', 'teaspoon', 'teaspoons']);
    if (wholeFruitItems.includes(normalizedKey)) {
      const hasPiece = quantityArray.some(q => q.unit === 'piece' || q.unit === '' || q.unit === 'pieces');
      if (hasPiece) {
        // Remove volume-based quantities — whole fruit covers juice/zest
        for (let i = quantityArray.length - 1; i >= 0; i--) {
          if (volumeUnits.has(quantityArray[i].unit)) {
            quantityArray.splice(i, 1);
          }
        }
        // Round up piece count to nearest 0.5
        for (const q of quantityArray) {
          if (q.unit === 'piece' || q.unit === '' || q.unit === 'pieces') {
            q.value = Math.ceil(q.value * 2) / 2;
          }
        }
      }
    }
    
    console.log(`🔍 Processing ingredient "${name}" → "${groceryName}" with quantities:`, quantitiesByUnit);
    
    // Check if item already exists in grocery list (using normalized name matching)
    const existingItem = groceryList.find(item => {
      if (!item || !item.name) return false;
      const { groceryName: existingGroceryName } = normalizeIngredientName(item.name);
      return existingGroceryName.toLowerCase() === normalizedKey;
    });

    if (!existingItem) {
      // Use the normalized grocery name for consistency
      const itemToAdd = groceryName;
      groceryList.push({name: itemToAdd, measurement: ''});
      
      // Ensure quantities object exists
      if (!itemQuantities || typeof itemQuantities !== 'object') {
        itemQuantities = {};
      }
      
      if (quantityArray.length > 0) {
        itemQuantities[itemToAdd] = quantityArray;
      } else {
        itemQuantities[itemToAdd] = [];
      }

      console.log(`📦 Added "${itemToAdd}" with quantity: ${formatQuantityDisplay(itemQuantities[itemToAdd])} (normalized from "${name}")`);

      // Set remembered price and aisle if we have them (check both original and normalized)
      const originalKey = name.toLowerCase();
      if (rememberedPrices) {
        if (rememberedPrices[normalizedKey]) {
          if (!itemPrices || typeof itemPrices !== 'object') {
            itemPrices = {};
          }
          itemPrices[itemToAdd] = rememberedPrices[normalizedKey];
        } else if (rememberedPrices[originalKey]) {
          if (!itemPrices || typeof itemPrices !== 'object') {
            itemPrices = {};
          }
          itemPrices[itemToAdd] = rememberedPrices[originalKey];
        }
      }
      
      // Use aisle from ingredient first, then fall back to aisle memory system
      if (!itemAisles || typeof itemAisles !== 'object') {
        itemAisles = {};
      }
      if (aisle) {
        itemAisles[itemToAdd] = aisle;
        rememberedAisles[normalizedKey] = aisle; // Also remember for future
      } else {
        // Use the aisle memory system to auto-assign
        const resolvedAisle = resolveAisleForItem(itemToAdd);
        if (resolvedAisle) {
          itemAisles[itemToAdd] = resolvedAisle;
        }
      }
      
      // Set source meals for new items
      if (sourceMeals && sourceMeals.length > 0) {
        itemSources[itemToAdd] = sourceMeals;
      }
    } else {
      const existingItemName = existingItem.name;
      
      if (!itemQuantities || typeof itemQuantities !== 'object') {
        itemQuantities = {};
      }
      
      const previousDisplay = formatQuantityDisplay(itemQuantities[existingItemName]);
      
      if (isStaple && quantityArray.length === 0) {
        itemQuantities[existingItemName] = [];
      } else {
        quantityArray.forEach(qty => {
          addQuantityToItem(existingItemName, qty);
        });
      }
      
      // Merge source meals for existing items (don't overwrite)
      if (sourceMeals && sourceMeals.length > 0) {
        const existingSources = itemSources[existingItemName] || [];
        sourceMeals.forEach(newSource => {
          const alreadyExists = existingSources.some(
            s => s.name === newSource.name && s.isCustom === newSource.isCustom
          );
          if (!alreadyExists) {
            existingSources.push(newSource);
          }
        });
        itemSources[existingItemName] = existingSources;
      }
      
      console.log(`📦 Updated "${existingItemName}" quantity: ${previousDisplay} → ${formatQuantityDisplay(itemQuantities[existingItemName])} (merged from "${name}")`);
    }
  });
}

function getMealMeta(mealName) {
  let cookTime = null;
  const cm = customMeals.find(m => m && m.name === mealName);
  if (cm) {
    cookTime = cm.cookingTime != null ? cm.cookingTime : null;
  }
  const recipeMatch = recipes.find(r => r.title === mealName);
  if (recipeMatch) {
    if (cookTime == null) cookTime = recipeMatch.cookingTime != null ? recipeMatch.cookingTime : null;
  }

  const clockIcon = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#F7941D" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:4px;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
  const cookTimeHtml = '<span style="white-space:nowrap;">' + clockIcon + (cookTime != null && cookTime > 0 ? cookTime : '\u2014') + ' min</span>';

  let ingredientCount = 0;
  if (recipeMatch && recipeMatch.ingredients) {
    ingredientCount = recipeMatch.ingredients.length;
  } else if (cm && cm.ingredients) {
    ingredientCount = cm.ingredients.length;
  }
  const listIcon = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:4px;"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';
  const ingredientCountHtml = ingredientCount > 0 ? '<span style="color:#ddd;margin:0 9px;font-size:16px;line-height:1;">\u2022</span><span style="white-space:nowrap;">' + listIcon + ingredientCount + ' ingredients</span>' : '';

  let costHtml = '';
  const mealData = (recipeMatch && recipeMatch.costPerServing > 0) ? recipeMatch : (cm && cm.costPerServing > 0 ? cm : null);
  if (mealData && mealData.costPerServing > 0) {
    costHtml = '<span style="color:#ddd;margin:0 9px;font-size:16px;line-height:1;">\u2022</span><span><span style="color:#555;font-weight:600;">~$' + mealData.costPerServing.toFixed(2) + '</span> / serving</span>';
  }

  return '<span style="display:flex;align-items:center;gap:0;flex-wrap:wrap;">' + cookTimeHtml + ingredientCountHtml + costHtml + '</span>';
}

function displayGeneratedMeals(selectedMeals, title, generationType = null) {
  const generatedMealsDiv = document.getElementById('generated-meals');
  if (!generatedMealsDiv) return;

  console.log('📅 displayGeneratedMeals called with:', { 
    meals: selectedMeals?.length || 0, 
    title, 
    generationType 
  });

  // Store generation info for reroll
  if (generationType) {
    lastGenerationType = generationType;
  }
  
  // Always update the current state
  lastGeneratedMeals = [...selectedMeals];
  lastGenerationTitle = title;
  
  // Always store in global variables for persistence
  window.lastGeneratedMeals = lastGeneratedMeals;
  window.lastGenerationTitle = lastGenerationTitle;
  window.lastGenerationType = lastGenerationType;
  
  // Always save to localStorage for persistence across refreshes
  saveGeneratedMealPlan(selectedMeals, title);

  if (selectedMeals.length === 0) {
    generatedMealsDiv.innerHTML = `
      <div class="generated-meals">
        <p style="text-align: center; color: #666666; font-style: italic;">No meals available! Please add some meals first.</p>
      </div>
    `;
  } else {
    const isDragEnabled = selectedMeals.length > 1;

    generatedMealsDiv.innerHTML = `
      <div class="generated-meals">
        <ul id="meal-plan-list" ${isDragEnabled ? 'class="sortable-meal-list"' : ''}>
          ${selectedMeals.map((meal, index) => {
            const isEatingOut = meal === "— Skipped —";
            const isEmpty = meal === null || meal === undefined;
            const dayLabel = selectedMeals.length > 1 ? getDayName(index) : '';

            if (isEmpty) {
              const hasRestorable = skippedOriginalMeals.hasOwnProperty(index);
              return `
                <li data-meal-index="${index}" class="meal-item empty-day-card drop-target-meal" onclick="changeGeneratedMeal(${index})">
                  <div style="display: flex; gap: 12px; width: 100%;">
                    <div style="flex: 1; min-width: 0;">
                      <div style="display: flex; flex-direction: column; gap: 4px;">
                        ${dayLabel ? `<span style="color: #F0A94E; font-size: 0.85rem; font-weight: 700; font-family: 'Quicksand', sans-serif; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px;">${dayLabel}</span>` : ''}
                        <span class="item-name" style="color: #999999; font-weight: 400; font-size: 15px; font-style: italic;">+ Add Meal</span>
                      </div>
                      ${hasRestorable ? `
                        <div style="display: flex; gap: 24px; margin-top: 10px; align-items: center;">
                          <span class="meal-action-link" onclick="event.stopPropagation(); restoreMeal(${index})" style="color: #999999; cursor: pointer; font-size: 11px; font-weight: 500; font-family: 'Quicksand', sans-serif;">Restore</span>
                        </div>
                      ` : ''}
                    </div>
                  </div>
                </li>
              `;
            }

            return `
              <li ${isDragEnabled && !isEatingOut ? 'draggable="true"' : ''} 
                  data-meal-index="${index}" 
                  class="meal-item ${isDragEnabled && !isEatingOut ? 'draggable-meal' : ''} ${isEatingOut ? 'eating-out-meal drop-target-meal' : ''}"
                  style="cursor: ${isEatingOut ? 'default' : 'pointer'}; position: relative;"
                  onclick="${!isEatingOut ? `changeGeneratedMeal(${index})` : ''}">
                <div style="display: flex; flex-direction: column; gap: 4px; padding-right: ${!isEatingOut ? '36px' : '0'};">
                  ${dayLabel ? `<span style="color: #F0A94E; font-size: 0.85rem; font-weight: 700; font-family: 'Quicksand', sans-serif; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px;">${dayLabel}</span>` : ''}
                  <span class="item-name" style="overflow: hidden; text-overflow: ellipsis; color: ${isEatingOut ? '#888888' : '#444444'}; font-weight: ${isEatingOut ? '400' : '600'}; font-size: 15px; font-style: ${isEatingOut ? 'italic' : 'normal'};">${meal}</span>
                  ${!isEatingOut ? (() => { const meta = getMealMeta(meal); return meta ? `<span style="color: #555555; font-size: 0.65rem; font-weight: 400; font-family: 'Quicksand', sans-serif;">${meta}</span>` : ''; })() : ''}
                  ${isEatingOut ? `<div style="margin-top: 10px;"><span class="meal-action-link" onclick="event.stopPropagation(); restoreMeal(${index})" style="color: #999999; cursor: pointer; font-size: 11px; font-weight: 500; font-family: 'Quicksand', sans-serif;">Restore</span></div>` : ''}
                </div>
                ${!isEatingOut ? `<span class="meal-action-link" onclick="event.stopPropagation(); rerollSingleMeal(${index})" style="position: absolute; right: 16px; top: 50%; transform: translateY(-50%); cursor: pointer; display: flex; align-items: center;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M21 2v6h-6" stroke="#3D3D3D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 12a9 9 0 0 1 15.36-6.36L21 8" stroke="#3D3D3D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 22v-6h6" stroke="#F7941D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 12a9 9 0 0 1-15.36 6.36L3 16" stroke="#F7941D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>` : ''}
              </li>
            `;
          }).join('')}
        </ul>
        ${lastPlanUsedSmartPlanner && selectedMeals.length === 7 ? `
          <p style="text-align: center; color: #888888; font-size: 13px; font-style: italic; font-family: 'Quicksand', sans-serif; margin: 12px 0 8px 0; padding: 0 16px;">Fresher ingredients are scheduled earlier</p>
        ` : ''}
        <p onclick="confirmClearAllMeals()" style="text-align: center; color: #CC4444; font-size: 12px; font-weight: 500; font-family: 'Quicksand', sans-serif; margin: 14px 0 8px 0; cursor: pointer; letter-spacing: 0.01em;">Clear Week</p>
      </div>
    `;

    // Add drag and drop functionality for multi-day plans
    if (isDragEnabled) {
      setupDragAndDrop();
    }
  }

  updateDockedGroceryBtn(currentSection);

  // Only update if we're on the relevant sections
  if (currentSection === 'grocery-section') {
    renderGroceryList();
    updateTotal();
  }
  saveData();
}

function generateSingleMeal() {
  // Get all meals shown on meal cards - same logic as renderMeals()
  let availableMeals = [];
  
  // Add meals from meals array (preset meal names)
  if (Array.isArray(meals)) {
    meals.forEach(meal => {
      if (typeof meal === 'string' && meal.trim()) {
        availableMeals.push(meal);
      }
    });
  }
  
  // Add custom meals (with or without ingredients - they're still valid meals)
  if (Array.isArray(customMeals)) {
    customMeals.forEach(meal => {
      if (meal && typeof meal === 'object' && meal.name) {
        if (!availableMeals.includes(meal.name)) {
          availableMeals.push(meal.name);
        }
      }
    });
  }

  if (availableMeals.length === 0) {
    displayGeneratedMeals([], "No meals available! Add some meals first.");
    return;
  }

  const randomMeal = availableMeals[Math.floor(Math.random() * availableMeals.length)];
  const selectedMeals = [randomMeal];

  // Single meal doesn't use Smart Planner - reset the flag
  lastPlanUsedSmartPlanner = false;

  // Don't auto-add ingredients - user must click "Generate Grocery List"
  saveData();
  displayGeneratedMeals(selectedMeals, "Your Random Meal", 'single');
}

// Legacy function - kept for backward compatibility
async function generateSingleCustomMeal() {
  generateSingleMeal();
}

function getMealData(mealName) {
  const r = recipes.find(rx => rx.title === mealName);
  const cm = customMeals.find(cx => cx && cx.name === mealName);
  const cookTime = (r && r.cookingTime) || (cm && cm.cookingTime) || Infinity;
  const costPerServing = (r && r.costPerServing > 0) ? r.costPerServing : (cm && cm.costPerServing > 0 ? cm.costPerServing : Infinity);
  const ingredients = (r && r.ingredients) || (cm && cm.ingredients) || [];
  return { cookTime, costPerServing, ingredients };
}

const PROTEIN_KEYWORDS = {
  chicken: ['chicken','poultry'],
  beef: ['beef','steak','ground beef','mince'],
  pork: ['pork','bacon','ham','sausage'],
  fish: ['salmon','tuna','cod','fish','tilapia','trout','sardine','mackerel','anchov'],
  shrimp: ['shrimp','prawn','lobster','crab','shellfish'],
  tofu: ['tofu','tempeh','seitan'],
  beans: ['beans','lentil','chickpea','legume'],
  eggs: ['egg','eggs'],
  lamb: ['lamb','mutton'],
  pasta: ['pasta','spaghetti','linguine','penne','macaroni','noodle']
};

function detectProteinType(ingredients) {
  const types = new Set();
  const allText = ingredients.map(i => (i.name || '').toLowerCase()).join(' ');
  for (const [type, keywords] of Object.entries(PROTEIN_KEYWORDS)) {
    if (keywords.some(kw => allText.includes(kw))) types.add(type);
  }
  return Array.from(types);
}

function scoreMealForPrefs(mealName, prefs, alreadySelected) {
  const data = getMealData(mealName);
  let score = Math.random() * 10;
  const debug = { meal: mealName, base: score.toFixed(1) };

  if (prefs.quickMeals) {
    if (data.cookTime <= 20) {
      score += 30;
      debug.quick = '+30 (<=20m)';
    } else if (data.cookTime <= 30) {
      score += 15;
      debug.quick = '+15 (<=30m)';
    } else if (data.cookTime < Infinity) {
      score += Math.max(0, 10 - (data.cookTime - 30) * 0.3);
      debug.quick = '+' + Math.max(0, 10 - (data.cookTime - 30) * 0.3).toFixed(1) + ' (>30m)';
    }
  }

  if (prefs.budgetMeals) {
    if (data.costPerServing <= 6) {
      score += 30;
      debug.budget = '+30 (<=$6)';
    } else if (data.costPerServing <= 10) {
      score += 15;
      debug.budget = '+15 (<=$10)';
    } else if (data.costPerServing < Infinity) {
      score += Math.max(0, 10 - (data.costPerServing - 10));
      debug.budget = '+' + Math.max(0, 10 - (data.costPerServing - 10)).toFixed(1) + ' (>$10)';
    }
  }

  if (prefs.highVariety && alreadySelected.length > 0) {
    const myProteins = detectProteinType(data.ingredients);
    const usedProteins = {};
    alreadySelected.forEach(name => {
      const d = getMealData(name);
      detectProteinType(d.ingredients).forEach(p => { usedProteins[p] = (usedProteins[p] || 0) + 1; });
    });

    let varietyPenalty = 0;
    myProteins.forEach(p => {
      if (usedProteins[p]) varietyPenalty += usedProteins[p] * 12;
    });

    if (myProteins.length > 0 && Object.keys(usedProteins).length > 0) {
      const isNew = myProteins.every(p => !usedProteins[p]);
      if (isNew) {
        score += 20;
        debug.variety = '+20 (new protein)';
      } else {
        score -= varietyPenalty;
        debug.variety = '-' + varietyPenalty + ' (repeat protein)';
      }
    }

    if (alreadySelected.length > 0) {
      const lastMeal = alreadySelected[alreadySelected.length - 1];
      const lastProteins = detectProteinType(getMealData(lastMeal).ingredients);
      const overlap = myProteins.filter(p => lastProteins.includes(p));
      if (overlap.length > 0) {
        score -= 10;
        debug.variety = (debug.variety || '') + ' -10 (back-to-back)';
      }
    }
  }

  return { score, debug };
}

function generate7DayMealPlan(smartPlannerEnabled = false, prefs = {}) {
  prefs = prefs || {};
  const useScoring = prefs.quickMeals || prefs.budgetMeals || prefs.highVariety;

  console.log('🗓️ [PLAN] Generating 7-day plan. Options:', {
    smartPlanner: smartPlannerEnabled,
    quickMeals: !!prefs.quickMeals,
    budgetMeals: !!prefs.budgetMeals,
    highVariety: !!prefs.highVariety
  });

  let availableMeals = [];
  if (Array.isArray(meals)) {
    meals.forEach(meal => {
      if (typeof meal === 'string' && meal.trim()) availableMeals.push(meal);
    });
  }
  if (Array.isArray(customMeals)) {
    customMeals.forEach(meal => {
      if (meal && typeof meal === 'object' && meal.name && !availableMeals.includes(meal.name)) {
        availableMeals.push(meal.name);
      }
    });
  }

  if (prefs.quickMeals) {
    const quickOnly = availableMeals.filter(m => {
      const d = getMealData(m);
      const ct = d.cookTime;
      const pass = ct > 0 && ct <= 20 && ct !== Infinity && Number.isFinite(ct);
      if (!pass) console.log('🗓️ [PLAN] Quick filter EXCLUDED:', m, 'cookTime:', ct);
      return pass;
    });
    console.log('🗓️ [PLAN] Quick filter applied:', quickOnly.length, 'of', availableMeals.length, 'meals pass. Kept:', quickOnly.map(m => m));
    if (quickOnly.length > 0) {
      availableMeals = quickOnly;
    } else {
      console.log('🗓️ [PLAN] No quick meals found, using all meals');
    }
  }

  if (availableMeals.length === 0) {
    displayGeneratedMeals([], "No meals available! Add some meals first.");
    return;
  }

  const selectedMeals = [];

  if (useScoring) {
    const debugLog = [];
    for (let day = 0; day < 7; day++) {
      const candidates = availableMeals.filter(m => !selectedMeals.includes(m) || availableMeals.length < 7);
      if (candidates.length === 0) break;

      const scored = candidates.map(m => {
        const { score, debug } = scoreMealForPrefs(m, prefs, selectedMeals);
        return { name: m, score, debug };
      });
      scored.sort((a, b) => b.score - a.score);

      const pick = scored[0];
      selectedMeals.push(pick.name);
      debugLog.push({ day: day + 1, chosen: pick.name, score: pick.score.toFixed(1), ...pick.debug });
    }

    while (selectedMeals.length < 7) {
      const randomMeal = availableMeals[Math.floor(Math.random() * availableMeals.length)];
      selectedMeals.push(randomMeal);
    }

    console.log('🗓️ [PLAN] Scored selection:', debugLog);
  } else {
    if (availableMeals.length < 7) {
      for (let i = 0; i < 7; i++) {
        selectedMeals.push(availableMeals[Math.floor(Math.random() * availableMeals.length)]);
      }
    } else {
      while (selectedMeals.length < 7) {
        const randomMeal = availableMeals[Math.floor(Math.random() * availableMeals.length)];
        if (!selectedMeals.includes(randomMeal)) selectedMeals.push(randomMeal);
      }
    }
  }

  if (smartPlannerEnabled) {
    selectedMeals.sort((a, b) => {
      const scoreA = calculateMealPerishabilityScore(a);
      const scoreB = calculateMealPerishabilityScore(b);
      return scoreB - scoreA;
    });
  }

  lastPlanUsedSmartPlanner = smartPlannerEnabled;
  saveData();
  displayGeneratedMeals(selectedMeals, "Your 7-Day Meal Plan", 'week');
}

// Legacy function - kept for backward compatibility
async function generate7DayCustomMealPlan() {
  generate7DayMealPlan(getSmartPlannerPreference());
}

// Keep the old function for backward compatibility
function generateMealPlan() {
  generate7DayMealPlan(getSmartPlannerPreference());
}

// ===== CUSTOM MEAL PLANNER FUNCTIONS =====
let customMealPlan = [null, null, null, null, null, null, null];
try {
  const savedPlan = localStorage.getItem('customMealPlan');
  if (savedPlan) customMealPlan = JSON.parse(savedPlan);
} catch(e) {}
let currentSelectionDay = null;
const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

let isCustomPlannerActive = false;

function showCustomMealPlanner() {
  const generatedMealsDiv = document.getElementById('generated-meals');
  const customPlannerDiv = document.getElementById('custom-meal-planner');
  const generatorButtons = document.querySelector('.generator-buttons');
  const generatorSection = document.getElementById('generator-section');
  const backButton = generatorSection?.querySelector('.back-button');
  
  if (generatedMealsDiv) generatedMealsDiv.style.display = 'none';
  if (generatorButtons) generatorButtons.style.display = 'none';
  if (customPlannerDiv) customPlannerDiv.style.display = 'block';
  
  isCustomPlannerActive = true;
  if (backButton) {
    backButton.onclick = function() { hideCustomMealPlanner(); };
  }
  
  renderCustomMealPlanner();
}

function hideCustomMealPlanner() {
  const generatedMealsDiv = document.getElementById('generated-meals');
  const customPlannerDiv = document.getElementById('custom-meal-planner');
  const generatorButtons = document.querySelector('.generator-buttons');
  const generatorSection = document.getElementById('generator-section');
  const backButton = generatorSection?.querySelector('.back-button');
  
  if (generatedMealsDiv) generatedMealsDiv.style.display = 'block';
  if (generatorButtons) generatorButtons.style.display = 'grid';
  if (customPlannerDiv) customPlannerDiv.style.display = 'none';
  
  isCustomPlannerActive = false;
  if (backButton) {
    backButton.onclick = function() { navigateToSection('home-section'); };
  }
}

function confirmClearAllMeals() {
  const existingModal = document.getElementById('clear-meals-confirm-modal');
  if (existingModal) existingModal.remove();

  const modal = document.createElement('div');
  modal.id = 'clear-meals-confirm-modal';
  modal.innerHTML = `
    <div style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 10001; padding: 20px;">
      <div style="background: white; border-radius: 20px; padding: 24px; max-width: 320px; width: 100%; text-align: center;">
        <h3 style="color: #2D2D2D; margin-bottom: 12px; font-size: 18px;">Clear Meal Plan?</h3>
        <p style="color: #666666; margin-bottom: 20px; font-size: 14px;">This will remove all meals from your plan.</p>
        <div class="modal-buttons" style="display: flex; gap: 10px; justify-content: center;">
          <button onclick="event.stopPropagation(); closeClearMealsModal();" style="padding: 4px 22px; height: 28px; box-sizing: border-box; font-size: 13px;">Cancel</button>
          <button onclick="executeClearAllMeals()" style="height: 32px; box-sizing: border-box; display: flex; align-items: center; color: #888888; background: transparent; border: none; box-shadow: none; font-size: 13px; font-weight: 600; cursor: pointer; font-family: 'Quicksand', sans-serif;">Clear All</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  
  modal.querySelector('div').addEventListener('click', (e) => {
    if (e.target === modal.querySelector('div')) closeClearMealsModal();
  });
}
window.confirmClearAllMeals = confirmClearAllMeals;

function closeClearMealsModal() {
  const modal = document.getElementById('clear-meals-confirm-modal');
  if (modal) {
    modal.style.pointerEvents = 'none';
    setTimeout(() => modal.remove(), 50);
  }
}
window.closeClearMealsModal = closeClearMealsModal;

function executeClearAllMeals() {
  closeClearMealsModal();
  clearAllMealsToPlanner();
  showPlannerToast('Meal plan cleared');
}
window.executeClearAllMeals = executeClearAllMeals;

function clearAllMealsToPlanner() {
  lastGeneratedMeals = [null, null, null, null, null, null, null];
  window.lastGeneratedMeals = lastGeneratedMeals;
  localStorage.setItem('lastGeneratedMeals', JSON.stringify(lastGeneratedMeals));
  localStorage.setItem('lastGenerationTitle', 'Your Meal Plan');
  
  // Reset Smart Planner flag when clearing plan
  lastPlanUsedSmartPlanner = false;
  localStorage.setItem('lastPlanUsedSmartPlanner', 'false');
  
  renderEmptyMealSlots();
  updateDockedGroceryBtn(currentSection);
}
window.clearAllMealsToPlanner = clearAllMealsToPlanner;

function renderEmptyMealSlots() {
  const generatedMealsDiv = document.getElementById('generated-meals');
  if (!generatedMealsDiv) return;
  
  const days = getOrderedDayNames();
  
  generatedMealsDiv.innerHTML = `
    <div class="generated-meals">
      <h3>Your Meal Plan</h3>
      <p style="text-align: center; color: #666666; font-style: italic; margin-bottom: 15px;">Tap a day to add a meal</p>
      <ul id="meal-plan-list">
        ${days.map((day, index) => `
          <li data-meal-index="${index}" class="meal-item empty-day-card" onclick="changeGeneratedMeal(${index})">
            <div style="display: flex; gap: 12px; width: 100%;">
              <div style="flex: 1; min-width: 0;">
                <div style="display: flex; flex-direction: column; gap: 4px;">
                  <span style="color: #F0A94E; font-size: 0.85rem; font-weight: 700; font-family: 'Quicksand', sans-serif; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px;">${day}:</span>
                  <span class="item-name" style="color: #999999; font-weight: 400; font-size: 15px; font-style: italic;">+ Add Meal</span>
                </div>
              </div>
            </div>
          </li>
        `).join('')}
      </ul>
      <div style="padding-bottom: 20px;"></div>
    </div>
  `;
}
window.renderEmptyMealSlots = renderEmptyMealSlots;

function renderCustomMealPlanner() {
  const daySlots = document.querySelectorAll('.custom-day-slot');
  
  daySlots.forEach((slot, index) => {
    const meal = customMealPlan[index];
    const contentDiv = slot.querySelector('.meal-slot-content');
    
    slot.classList.remove('has-meal', 'eating-out');
    
    if (meal === "— Skipped —") {
      slot.classList.add('eating-out');
      contentDiv.innerHTML = `
        <span class="eating-out-text" style="color: #666666; font-style: italic;">Skipped</span>
        <div class="meal-slot-actions">
          <button class="meal-slot-btn-text remove" onclick="event.stopPropagation(); clearDayMeal(${index})">Remove</button>
        </div>
      `;
    } else if (meal) {
      slot.classList.add('has-meal');
      contentDiv.innerHTML = `
        <span class="selected-meal-name">${meal}</span>
        <div class="meal-slot-actions">
          <button class="meal-slot-btn-text" onclick="event.stopPropagation(); openMealSelectionModal(${index})">Change</button>
          <button class="meal-slot-btn-text remove" onclick="event.stopPropagation(); clearDayMeal(${index})">Remove</button>
        </div>
      `;
    } else {
      contentDiv.innerHTML = `<span class="empty-slot-text">+ Add Meal</span>`;
    }
  });
}

function openMealSelectionModal(dayIndex) {
  currentSelectionDay = dayIndex;
  const modal = document.getElementById('meal-selection-modal');
  const subtitle = document.getElementById('meal-selection-subtitle');
  const searchInput = document.getElementById('meal-search-input');
  
  if (subtitle) subtitle.textContent = `For ${getFullDayName(dayIndex)}`;
  if (searchInput) searchInput.value = '';
  resetSheetChips();
  const removeBtn = document.getElementById('sheet-remove-btn');
  if (removeBtn) removeBtn.textContent = `Remove meal from ${getFullDayName(dayIndex)}`;
  
  populateMealSelectionList();
  
  if (modal) {
    modal.style.display = 'block';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        modal.classList.add('visible');
      });
    });
    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.width = '100%';
    initSheetSwipe(modal);
  }
}

function closeMealSelectionModal() {
  const modal = document.getElementById('meal-selection-modal');
  if (modal) {
    modal.classList.remove('visible');
    setTimeout(() => {
      modal.style.display = 'none';
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.width = '';
      resetSheetState();
    }, 300);
  }
  currentSelectionDay = null;
  window.generatedMealChangeIndex = undefined;
}

let sheetExpanded = false;
let sheetDragState = null;

function initSheetSwipe(modal) {
  const content = modal.querySelector('.meal-selection-content');
  if (!content) return;
  
  const dragZone = content.querySelector('.sheet-drag-zone');
  if (!dragZone) return;
  
  // Remove old listeners by replacing the drag zone
  const newDragZone = dragZone.cloneNode(true);
  dragZone.parentNode.replaceChild(newDragZone, dragZone);
  
  sheetExpanded = true;
  content.style.maxHeight = '100dvh';
  content.style.borderRadius = '0';
  sheetDragState = { content, startY: 0, currentY: 0, dragging: false };
  
  function onStart(clientY) {
    sheetDragState.startY = clientY;
    sheetDragState.currentY = 0;
    sheetDragState.dragging = true;
    content.style.transition = 'none';
  }
  
  function onMove(clientY) {
    if (!sheetDragState.dragging) return;
    const delta = clientY - sheetDragState.startY;
    sheetDragState.currentY = delta;
    content.style.transform = 'translateY(' + Math.max(0, delta) + 'px)';
  }
  
  function onEnd() {
    if (!sheetDragState.dragging) return;
    sheetDragState.dragging = false;
    const d = sheetDragState.currentY;
    content.style.transition = 'transform 0.3s cubic-bezier(0.32,0.72,0,1)';
    
    if (d > 80) {
      closeMealSelectionModal();
    } else {
      content.style.transform = 'translateY(0)';
    }
    sheetDragState.currentY = 0;
  }
  
  newDragZone.addEventListener('touchstart', function(e) {
    onStart(e.touches[0].clientY);
  }, { passive: true });
  
  newDragZone.addEventListener('touchmove', function(e) {
    onMove(e.touches[0].clientY);
  }, { passive: true });
  
  newDragZone.addEventListener('touchend', onEnd, { passive: true });
  newDragZone.addEventListener('touchcancel', onEnd, { passive: true });
  
  newDragZone.addEventListener('mousedown', function(e) {
    e.preventDefault();
    onStart(e.clientY);
    function mm(ev) { onMove(ev.clientY); }
    function mu() { onEnd(); document.removeEventListener('mousemove', mm); document.removeEventListener('mouseup', mu); }
    document.addEventListener('mousemove', mm);
    document.addEventListener('mouseup', mu);
  });
}

function resetSheetState() {
  const modal = document.getElementById('meal-selection-modal');
  if (modal) {
    const content = modal.querySelector('.meal-selection-content');
    if (content) {
      content.style.maxHeight = '';
      content.style.borderRadius = '';
      content.style.transform = '';
      content.style.transition = '';
    }
  }
  sheetExpanded = false;
  sheetDragState = null;
}

let currentSheetChip = 'all';

function setSheetChip(chip) {
  currentSheetChip = chip;
  const chips = document.querySelectorAll('#sheet-chips .meals-chip');
  chips.forEach(c => c.classList.toggle('active', c.dataset.chip === chip));
  filterMealSelection();
}
window.setSheetChip = setSheetChip;

function resetSheetChips() {
  currentSheetChip = 'all';
  const chips = document.querySelectorAll('#sheet-chips .meals-chip');
  chips.forEach(c => c.classList.toggle('active', c.dataset.chip === 'all'));
}

function populateMealSelectionList(filterText = '') {
  const listContainer = document.getElementById('meal-selection-list');
  if (!listContainer) return;
  
  const presetMealNames = Object.keys(presetMeals);
  const validCustomMeals = Array.isArray(customMeals) ? 
    customMeals.filter(meal => 
      meal && typeof meal === 'object' && meal.name && 
      Array.isArray(meal.ingredients) && meal.ingredients.length > 0
    ) : [];
  
  let allMeals = [];
  
  presetMealNames.forEach(name => {
    allMeals.push({ name, isCustom: false, isFav: isMealFavourited(name) });
  });
  
  validCustomMeals.forEach(meal => {
    allMeals.push({ name: meal.name, isCustom: true, isFav: isMealFavourited(meal.name) });
  });
  
  allMeals.sort((a, b) => {
    if (a.isFav && !b.isFav) return -1;
    if (!a.isFav && b.isFav) return 1;
    return a.name.localeCompare(b.name);
  });
  
  if (filterText) {
    const filter = filterText.toLowerCase();
    allMeals = allMeals.filter(m => m.name.toLowerCase().includes(filter));
  }

  if (currentSheetChip === 'favourites') {
    allMeals = allMeals.filter(m => m.isFav);
  } else if (currentSheetChip === 'quick') {
    allMeals = allMeals.filter(m => {
      const r = recipes.find(rx => rx.title === m.name);
      const cm = customMeals.find(cx => cx && cx.name === m.name);
      const ct = (r && r.cookingTime) || (cm && cm.cookingTime) || Infinity;
      return ct <= 20 && ct > 0;
    });
  } else if (currentSheetChip === 'budget') {
    allMeals = allMeals.filter(m => {
      const r = recipes.find(rx => rx.title === m.name);
      const cm = customMeals.find(cx => cx && cx.name === m.name);
      const cps = (r && r.costPerServing > 0) ? r.costPerServing : (cm && cm.costPerServing > 0 ? cm.costPerServing : 0);
      return cps > 0 && cps <= 8;
    });
  }

  if (allMeals.length === 0) {
    listContainer.innerHTML = `
      <div style="text-align: center; padding: 30px; color: #666666; font-style: italic;">
        ${filterText ? 'No meals match your search' : 'No meals available. Add some meals first!'}
      </div>
    `;
    return;
  }
  
  const clockSvg = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#F7941D" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
  const listSvg = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';

  listContainer.innerHTML = allMeals.map(meal => {
    const onclick = window.generatedMealChangeIndex !== undefined
      ? `selectMealFromGenerated('${meal.name.replace(/'/g, "\\'")}')`
      : `selectMealForDay('${meal.name.replace(/'/g, "\\''")}')`;

    let cookTime = null;
    let ingredientCount = 0;
    let costPerServing = 0;

    const recipeMatch = recipes.find(r => r.title === meal.name);
    const customMatch = customMeals.find(m => m && m.name === meal.name);

    if (recipeMatch) {
      cookTime = recipeMatch.cookingTime || null;
      ingredientCount = recipeMatch.ingredients ? recipeMatch.ingredients.length : 0;
      if (recipeMatch.costPerServing > 0) costPerServing = recipeMatch.costPerServing;
    }
    if (!cookTime && customMatch) cookTime = customMatch.cookingTime || null;
    if (!ingredientCount && customMatch && customMatch.ingredients) ingredientCount = customMatch.ingredients.length;
    if (!costPerServing && customMatch && customMatch.costPerServing > 0) costPerServing = customMatch.costPerServing;

    const cookTimeDisplay = (cookTime != null && cookTime > 0) ? cookTime : '—';
    const ingredientHtml = ingredientCount > 0
      ? '<span style="color:#ddd;margin:0 7px;font-size:3px;line-height:1;">●</span><span style="white-space:nowrap;">' + listSvg + ingredientCount + '</span>'
      : '';
    const costHtml = costPerServing > 0
      ? '<span style="color:#ddd;margin:0 7px;font-size:3px;line-height:1;">●</span><span style="color:#666;font-weight:600;">$' + costPerServing.toFixed(2) + '</span><span style="color:#aaa;">/srv</span>'
      : '';

    const heartSvg = `<svg viewBox="0 0 24 24" width="15" height="15"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>`;

    return `<div class="meal-selection-item" onclick="${onclick}">
      <div class="meal-card-content">
        <h4>${meal.name}</h4>
        <div class="meal-card-meta">
          <span style="white-space:nowrap;">${clockSvg}${cookTimeDisplay}m</span>
          ${ingredientHtml}
          ${costHtml}
        </div>
      </div>
      <span class="meal-fav-heart ${meal.isFav ? 'filled' : 'empty'}">
        ${heartSvg}
      </span>
    </div>`;
  }).join('');
}

function filterMealSelection() {
  const searchInput = document.getElementById('meal-search-input');
  if (searchInput) {
    populateMealSelectionList(searchInput.value);
  }
}

function selectMealForDay(mealName) {
  if (currentSelectionDay !== null && currentSelectionDay >= 0 && currentSelectionDay < 7) {
    customMealPlan[currentSelectionDay] = mealName;
    renderCustomMealPlanner();
    localStorage.setItem('customMealPlan', JSON.stringify(customMealPlan));
    closeMealSelectionModal();
  }
}

function setEatingOutForDay() {
  // Check if we're changing a generated meal slot
  if (window.generatedMealChangeIndex !== undefined) {
    const mealIndex = window.generatedMealChangeIndex;
    if (mealIndex >= 0 && mealIndex < lastGeneratedMeals.length) {
      const currentMeal = lastGeneratedMeals[mealIndex];
      // Save original value before removing for restore functionality
      if (currentMeal && currentMeal !== "— Skipped —" && currentMeal !== null) {
        skippedOriginalMeals[mealIndex] = currentMeal;
      }
      // Set to null to show empty "+ Add Meal" slot (same as old Remove behavior)
      lastGeneratedMeals[mealIndex] = null;
      displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle, lastGenerationType);
      closeMealSelectionModal();
    }
    return;
  }
  
  // Otherwise handle custom meal planner
  if (currentSelectionDay !== null && currentSelectionDay >= 0 && currentSelectionDay < 7) {
    customMealPlan[currentSelectionDay] = "— Skipped —";
    renderCustomMealPlanner();
    closeMealSelectionModal();
  }
}

function clearDayMeal(dayIndex) {
  if (dayIndex >= 0 && dayIndex < 7) {
    customMealPlan[dayIndex] = null;
    renderCustomMealPlanner();
    localStorage.setItem('customMealPlan', JSON.stringify(customMealPlan));
  }
}

function clearCustomMealPlanner() {
  customMealPlan = [null, null, null, null, null, null, null];
  renderCustomMealPlanner();
  localStorage.setItem('customMealPlan', JSON.stringify(customMealPlan));
}

function changeGeneratedMeal(mealIndex) {
  window.generatedMealChangeIndex = mealIndex;
  
  const modal = document.getElementById('meal-selection-modal');
  const subtitle = document.getElementById('meal-selection-subtitle');
  const searchInput = document.getElementById('meal-search-input');
  
  const dayLabel = lastGeneratedMeals.length > 1 ? getFullDayName(mealIndex) : '';
  if (subtitle) subtitle.textContent = dayLabel ? `For ${dayLabel}` : '';
  if (searchInput) searchInput.value = '';
  resetSheetChips();
  const removeBtn = document.getElementById('sheet-remove-btn');
  if (removeBtn) removeBtn.textContent = dayLabel ? `Remove meal from ${dayLabel}` : 'Remove meal';
  
  populateMealSelectionList();
  
  if (modal) {
    modal.style.display = 'block';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        modal.classList.add('visible');
      });
    });
    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.width = '100%';
    initSheetSwipe(modal);
  }
}

function selectMealFromGenerated(mealName) {
  const mealIndex = window.generatedMealChangeIndex;
  if (mealIndex !== undefined && mealIndex >= 0 && mealIndex < lastGeneratedMeals.length) {
    lastGeneratedMeals[mealIndex] = mealName;
    
    // Manually changing a meal breaks the Smart Planner ordering
    lastPlanUsedSmartPlanner = false;
    localStorage.setItem('lastPlanUsedSmartPlanner', 'false');
    
    displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle, lastGenerationType);
    closeMealSelectionModal();
  }
}

function finishCustomMealPlan() {
  // Get all meals from custom plan (including skipped days)
  const mealsWithSkipped = customMealPlan.filter(m => m !== null);
  
  if (mealsWithSkipped.length === 0) {
    showCustomAlert('Please add at least one meal to your plan first!', 'warning', 'No Meals Selected');
    return;
  }
  
  // Custom plans don't use Smart Planner - reset the flag
  lastPlanUsedSmartPlanner = false;
  
  // Store the custom meal plan
  lastGeneratedMeals = mealsWithSkipped;
  lastGenerationTitle = "Your Custom Meal Plan";
  lastGenerationType = 'customPlan';
  
  // Display meals in the generator view
  displayGeneratedMeals(mealsWithSkipped, "Your Custom Meal Plan", 'customPlan');
  
  // Hide the custom meal planner and show the main meal plan display
  hideCustomMealPlanner();
}

function generateGroceryListFromCustomPlan() {
  const actualMeals = customMealPlan.filter(meal => meal && meal !== "— Skipped —");
  
  if (actualMeals.length === 0) {
    showCustomAlert('Please add at least one meal to your plan first!', 'warning', 'No Meals Selected');
    return;
  }
  
  // Show confirmation modal with pantry exclusion option
  showCreateGroceryConfirmModal(actualMeals, (excludePantryItems) => {
    lastGeneratedMeals = [...customMealPlan.filter(m => m !== null)];
    lastGenerationTitle = "Your Custom Meal Plan";
    lastGenerationType = 'customPlan';
    
    groceryList = [];
    itemQuantities = {};
    itemPrices = {};
    itemAisles = {};
    checkedItems = {};
    
    window.groceryList = [];
    window.itemQuantities = {};
    window.itemPrices = {};
    window.itemAisles = {};
    
    // Clear checkedItems from localStorage too
    localStorage.removeItem('checkedGroceryItems');
    
    // Clear previous excluded items before generating new list
    lastExcludedItems = [];
    
    addMealIngredientsToGrocery(actualMeals, excludePantryItems);
    
    // Save excluded items for review UI
    if (excludePantryItems && lastExcludedItems.length > 0) {
      saveExcludedItems();
    } else {
      clearExcludedItems();
    }
    
    // Save grocery list to localStorage
    saveData();
    
    setTimeout(() => {
      renderGroceryList();
      updateTotal();
    }, 100);
    
    showCustomAlert('Your grocery list is ready.<br><span style="color: #F7941D; font-size: 13px; font-weight: 500; display: block; margin-top: 8px;">Please tick off items you already have before shopping</span>', 'success', 'Ingredients added', () => {
      navigateToSection('grocery-section');
    });
  });
}

window.showCustomMealPlanner = showCustomMealPlanner;
window.hideCustomMealPlanner = hideCustomMealPlanner;
window.openMealSelectionModal = openMealSelectionModal;
window.closeMealSelectionModal = closeMealSelectionModal;
window.selectMealForDay = selectMealForDay;
window.selectMealFromGenerated = selectMealFromGenerated;
window.changeGeneratedMeal = changeGeneratedMeal;
window.setEatingOutForDay = setEatingOutForDay;
window.clearDayMeal = clearDayMeal;
window.clearCustomMealPlanner = clearCustomMealPlanner;
window.finishCustomMealPlan = finishCustomMealPlan;
window.generateGroceryListFromCustomPlan = generateGroceryListFromCustomPlan;
window.filterMealSelection = filterMealSelection;

// ===== MODAL FUNCTIONS =====
function showPriceModal() {
  const modal = document.getElementById('price-modal');
  if (modal) {
    modal.style.display = 'flex';
    const input = document.getElementById('price-input');
    if (input) input.focus();
  }
}

function closePriceModal() {
  const modal = document.getElementById('price-modal');
  if (modal) {
    modal.style.display = 'none';
  }
  currentPriceItem = null;
}

async function savePrice() {
  const priceInput = document.getElementById('price-input');
  if (!priceInput) return;

  const priceValue = priceInput.value.trim();

  if (currentPriceItem) {
    // If the input is empty, remove the price
    if (priceValue === '') {
      delete itemPrices[currentPriceItem];
      delete rememberedPrices[currentPriceItem.toLowerCase()];
      
      // Update in Supabase
      await updateGroceryItemInSupabase(currentPriceItem, { price: null });
      
      renderGroceryList();
      updateTotal();
      await saveData();
    } else {
      const price = parseFloat(priceValue);

      if (!isNaN(price) && price >= 0) {
        // Remember this price for future use
        rememberedPrices[currentPriceItem.toLowerCase()] = price;
        itemPrices[currentPriceItem] = price;

        // Update in Supabase
        await updateGroceryItemInSupabase(currentPriceItem, { price: price });

        renderGroceryList();
        updateTotal();
        await saveData();
      }
    }
  }

  priceInput.value = '';
  closePriceModal();
}

function editPrice(itemName) {
  currentPriceItem = itemName;
  const currentPrice = itemPrices[itemName];
  const input = document.getElementById('price-input');
  if (currentPrice && input) {
    input.value = currentPrice.toFixed(2);
  }
  showPriceModal();
}



// ===== EDIT MEAL MODAL FUNCTIONS =====
function showEditMealModal(mealIndex, isCustom = false) {
  const modal = document.getElementById('edit-meal-modal');
  const nameInput = document.getElementById('edit-meal-name');
  const ingredientsInput = document.getElementById('edit-meal-ingredients');
  const instructionsInput = document.getElementById('edit-meal-instructions');
  const titleElement = document.getElementById('edit-meal-title');

  if (!modal || !nameInput || !ingredientsInput) return;

  currentEditMealIndex = mealIndex;
  currentEditMealIsCustom = isCustom;

  if (isCustom) {
    const meal = customMeals[mealIndex];
    currentEditMeal = meal;
    nameInput.value = meal.name;
    ingredientsInput.value = meal.ingredients.join(', ');
    
    // Get instructions from meal, or fall back to recipe if it exists
    let instructionsText = meal.instructions || '';
    if (!instructionsText && recipes) {
      const recipe = recipes.find(r => r.title === meal.name);
      if (recipe && recipe.instructions && recipe.instructions.length > 0) {
        instructionsText = recipe.instructions.join('\n');
      }
    }
    if (instructionsInput) instructionsInput.value = instructionsText;
    titleElement.textContent = 'Edit Custom Meal';
  } else {
    const mealName = meals[mealIndex];
    currentEditMeal = mealName;
    nameInput.value = mealName;

    // Get ingredients from preset meals or leave empty if it's a simple meal
    const ingredients = presetMeals[mealName] ? presetMeals[mealName].join(', ') : '';
    ingredientsInput.value = ingredients;
    
    // Check if there's a recipe with instructions
    let instructionsText = '';
    if (recipes) {
      const recipe = recipes.find(r => r.title === mealName);
      if (recipe && recipe.instructions && recipe.instructions.length > 0) {
        instructionsText = recipe.instructions.join('\n');
      }
    }
    if (instructionsInput) instructionsInput.value = instructionsText;
    titleElement.textContent = 'Edit Meal';
  }

  modal.style.display = 'flex';
  nameInput.focus();
}

function closeEditMealModal() {
  const modal = document.getElementById('edit-meal-modal');
  if (modal) {
    modal.style.display = 'none';
  }
  currentEditMeal = null;
  currentEditMealIndex = null;
  currentEditMealIsCustom = false;
}

function saveEditedMeal() {
  const nameInput = document.getElementById('edit-meal-name');
  const ingredientsInput = document.getElementById('edit-meal-ingredients');
  const instructionsInput = document.getElementById('edit-meal-instructions');

  if (!nameInput || !ingredientsInput) return;

  const newName = nameInput.value.trim();
  // Split by commas or newlines for flexible ingredient entry
  const newIngredients = ingredientsInput.value.trim().split(/[,\n]+/).map(ing => ing.trim()).filter(ing => ing);
  const newInstructionsText = instructionsInput ? instructionsInput.value.trim() : '';
  // Split instructions by newlines for step-by-step entry
  const newInstructions = newInstructionsText ? newInstructionsText.split(/\n+/).map(inst => inst.trim()).filter(inst => inst) : [];

  if (!newName) {
    showCustomAlert('Please enter a meal name!', 'warning', 'Missing Name');
    return;
  }

  if (newIngredients.length === 0) {
    showCustomAlert('Please enter at least one ingredient!', 'warning', 'Missing Ingredients');
    return;
  }

  // Check if name already exists (but allow keeping the same name)
  const nameExists = currentEditMealIsCustom 
    ? customMeals.some((meal, index) => meal.name.toLowerCase() === newName.toLowerCase() && index !== currentEditMealIndex)
    : meals.some((meal, index) => meal.toLowerCase() === newName.toLowerCase() && index !== currentEditMealIndex);

  if (nameExists) {
    showCustomAlert('A meal with this name already exists!', 'warning', 'Duplicate Name');
    return;
  }

  // Update the meal
  if (currentEditMealIsCustom) {
    const updatedMeal = {
      name: newName,
      ingredients: newIngredients,
      instructions: newInstructions,
      isCustom: true
    };
    updateMealCost(updatedMeal);
    customMeals[currentEditMealIndex] = updatedMeal;
  } else {
    // For simple meals, convert to custom meal if ingredients were added/changed
    const originalIngredients = presetMeals[currentEditMeal] ? presetMeals[currentEditMeal] : [];
    const ingredientsChanged = JSON.stringify(originalIngredients.sort()) !== JSON.stringify(newIngredients.sort());

    if (ingredientsChanged || newName !== currentEditMeal) {
      // Remove from simple meals and add to custom meals
      meals.splice(currentEditMealIndex, 1);
      const convertedMeal = {
        name: newName,
        ingredients: newIngredients,
        instructions: newInstructions,
        isCustom: true
      };
      updateMealCost(convertedMeal);
      customMeals.push(convertedMeal);
    } else {
      // Just update the name if no ingredient changes
      meals[currentEditMealIndex] = newName;
    }
  }

  renderMeals();
  saveData();
  closeEditMealModal();

  showPlannerToast('Meal updated');
}

// ===== AISLE MODAL FUNCTIONS =====
function showAisleModal() {
  const modal = document.getElementById('aisle-modal');
  if (modal) {
    modal.style.display = 'flex';
    populateAisleSuggestions();
    const input = document.getElementById('aisle-input');
    if (input) input.focus();
  }
}

function closeAisleModal() {
  const modal = document.getElementById('aisle-modal');
  if (modal) {
    modal.style.display = 'none';
  }
  currentAisleItem = null;
}

function populateAisleSuggestions() {
  const suggestionsContainer = document.getElementById('aisle-suggestions');
  if (!suggestionsContainer) return;

  // Get all unique aisles from remembered aisles and custom aisles
  const allAisles = [...new Set([...customAisles, ...Object.values(rememberedAisles)])];

  suggestionsContainer.innerHTML = '';

  if (allAisles.length > 0) {
    allAisles.sort().forEach(aisle => {
      const suggestion = document.createElement('div');
      suggestion.className = 'aisle-suggestion';
      suggestion.textContent = aisle;
      suggestion.onclick = () => selectAisleSuggestion(aisle);
      suggestionsContainer.appendChild(suggestion);
    });
  }
}

function selectAisleSuggestion(aisle) {
  const input = document.getElementById('aisle-input');
  if (input) {
    input.value = aisle;
    input.focus();
  }
}

async function saveAisle() {
  const aisleInput = document.getElementById('aisle-input');
  if (!aisleInput) return;

  const aisle = aisleInput.value.trim();

  if (currentAisleItem) {
    if (aisle) {
      // Add to custom aisles if it's new
      if (!customAisles.includes(aisle)) {
        customAisles.push(aisle);
        customAisles.sort();
      }

      // Remember this aisle for future use
      rememberedAisles[currentAisleItem.toLowerCase()] = aisle;
      itemAisles[currentAisleItem] = aisle;

      // Update in Supabase
      await updateGroceryItemInSupabase(currentAisleItem, { aisle: aisle });

      // Always update the display
      renderGroceryList();
      updateTotal();
      await saveData();

      // Now check if we need to ask for price (only for new items being checked off)
      const itemKey = currentAisleItem.toLowerCase();
      const isCheckingOff = !rememberedPrices[itemKey] && !itemPrices[currentAisleItem];

      if (isCheckingOff) {
        currentPriceItem = currentAisleItem;
        closeAisleModal();
        showPriceModal();
        return;
      }
    } else {
      // If aisle is empty, remove the aisle assignment
      delete itemAisles[currentAisleItem];
      delete rememberedAisles[currentAisleItem.toLowerCase()];

      // Update in Supabase
      await updateGroceryItemInSupabase(currentAisleItem, { aisle: null });

      renderGroceryList();
      updateTotal();
      await saveData();
    }
  }

  aisleInput.value = '';
  closeAisleModal();
}

function showAisleManagementModal() {
  const modal = document.getElementById('aisle-management-modal');
  if (modal) {
    modal.style.display = 'flex';
    renderAisleManagement();
  }
}

function closeAisleManagementModal() {
  const modal = document.getElementById('aisle-management-modal');
  if (modal) {
    modal.style.display = 'none';
  }
}

function renderAisleManagement() {
  const container = document.getElementById('aisle-management-list');
  if (!container) return;

  container.innerHTML = '';

  if (customAisles.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #666666; font-style: italic;">No custom aisles created yet.</p>';
    return;
  }

  customAisles.forEach((aisle, index) => {
    const aisleItem = document.createElement('div');
    aisleItem.className = 'aisle-management-item';
    aisleItem.innerHTML = `
      <span class="aisle-name">${aisle}</span>
      <div class="aisle-actions">
        <button class="edit-aisle-btn" onclick="editAisle(${index})" title="Edit aisle">✏️</button>
        <button class="delete-aisle-btn" onclick="deleteAisle(${index})" title="Delete aisle">🗑️</button>
      </div>
    `;
    container.appendChild(aisleItem);
  });
}

function addNewAisle() {
  const input = document.getElementById('new-aisle-input');
  if (!input) return;

  const newAisle = input.value.trim();
  if (newAisle && !customAisles.includes(newAisle)) {
    customAisles.push(newAisle);
    customAisles.sort();
    input.value = '';
    renderAisleManagement();
    saveData();

    showCustomAlert(`"${newAisle}" aisle has been added!`, 'success', 'Aisle Added');
  } else if (customAisles.includes(newAisle)) {
    showCustomAlert('This aisle already exists!', 'warning', 'Duplicate Aisle');
  }
}

function editAisle(index) {
  const currentName = customAisles[index];
  const newName = prompt('Edit aisle name:', currentName);

  if (newName && newName.trim() !== '' && newName.trim() !== currentName) {
    const trimmedName = newName.trim();

    if (customAisles.includes(trimmedName)) {
      showCustomAlert('This aisle name already exists!', 'warning', 'Duplicate Aisle');
      return;
    }

    // Update all remembered aisles that use this aisle
    Object.keys(rememberedAisles).forEach(itemKey => {
      if (rememberedAisles[itemKey] === currentName) {
        rememberedAisles[itemKey] = trimmedName;
      }
    });

    // Update all current item aisles that use this aisle
    Object.keys(itemAisles).forEach(itemKey => {
      if (itemAisles[itemKey] === currentName) {
        itemAisles[itemKey] = trimmedName;
      }
    });

    customAisles[index] = trimmedName;
    customAisles.sort();
    renderAisleManagement();
    renderGroceryList(); // Re-render grocery list to show updated aisles
    saveData();

    showCustomAlert(`Aisle renamed to "${trimmedName}"!`, 'success', 'Aisle Updated');
  }
}

function deleteAisle(index) {
  const aisleName = customAisles[index];
  const confirmDelete = confirm(`Are you sure you want to delete the "${aisleName}" aisle?\n\nThis will not affect items already assigned to this aisle.`);

  if (confirmDelete) {
    customAisles.splice(index, 1);
    renderAisleManagement();
    saveData();

    showCustomAlert(`"${aisleName}" aisle has been deleted!`, 'success', 'Aisle Deleted');
  }
}

function quickAssignAisle(itemName, aisle) {
  // Remember this aisle assignment
  rememberedAisles[itemName.toLowerCase()] = aisle;
  itemAisles[itemName] = aisle;

  renderGroceryList();
  saveData();
}

// ===== DRAG AND DROP FUNCTIONS =====
let draggedElement = null;

function setupDragAndDrop() {
  const mealItems = document.querySelectorAll('.draggable-meal');
  mealItems.forEach(item => {
    item.addEventListener('dragstart', handleDragStart);
    item.addEventListener('dragover', handleDragOver);
    item.addEventListener('drop', handleDrop);
    item.addEventListener('dragend', handleDragEnd);
  });

  const dropTargets = document.querySelectorAll('.drop-target-meal');
  dropTargets.forEach(item => {
    item.addEventListener('dragover', handleDragOver);
    item.addEventListener('drop', handleDrop);
    item.addEventListener('dragend', handleDragEnd);
  });
}

function handleDragStart(e) {
  draggedElement = this;
  this.style.opacity = '0.5';
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/html', this.outerHTML);
}

function handleDragOver(e) {
  if (e.preventDefault) {
    e.preventDefault();
  }
  e.dataTransfer.dropEffect = 'move';
  return false;
}

function handleDrop(e) {
  if (e.stopPropagation) {
    e.stopPropagation();
  }

  if (draggedElement !== this) {
    const draggedIndex = parseInt(draggedElement.getAttribute('data-meal-index'));
    const targetIndex = parseInt(this.getAttribute('data-meal-index'));

    const targetMeal = lastGeneratedMeals[targetIndex];
    const isTargetEmpty = !targetMeal || targetMeal === "— Skipped —";

    if (isTargetEmpty) {
      lastGeneratedMeals[targetIndex] = lastGeneratedMeals[draggedIndex];
      lastGeneratedMeals[draggedIndex] = null;
    } else {
      const temp = lastGeneratedMeals[draggedIndex];
      lastGeneratedMeals[draggedIndex] = lastGeneratedMeals[targetIndex];
      lastGeneratedMeals[targetIndex] = temp;
    }

    displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
  }

  return false;
}

function handleDragEnd(e) {
  if (draggedElement) {
    draggedElement.style.opacity = '1';
  }
  draggedElement = null;
}

// ===== CUSTOM ALERT FUNCTIONS =====
function showCustomAlert(message, type = 'info', title = 'Information', callback = null) {
  const modal = document.getElementById('custom-alert-modal');
  const icon = document.getElementById('alert-icon');
  const titleElement = document.getElementById('alert-title');
  const messageElement = document.getElementById('alert-message');
  const okButton = document.getElementById('alert-ok-btn');

  if (!modal) return;

  titleElement.textContent = title;
  messageElement.innerHTML = message;

  // Set icon and style based on type
  switch (type) {
    case 'success':
      icon.textContent = '✅';
      icon.className = 'alert-icon success';
      break;
    case 'error':
      icon.textContent = '❌';
      icon.className = 'alert-icon error';
      break;
    case 'warning':
      icon.textContent = '⚠️';
      icon.className = 'alert-icon warning';
      break;
    default:
      icon.textContent = 'ℹ️';
      icon.className = 'alert-icon info';
  }

  // Set up callback
  okButton.onclick = () => {
    closeCustomAlert();
    if (callback) callback();
  };

  // Show modal
  modal.classList.add('show');
}

function closeCustomAlert() {
  const modal = document.getElementById('custom-alert-modal');
  if (modal) {
    modal.classList.remove('show');
  }
}

// ===== COLOR THEME FUNCTIONS =====
function changeColorTheme(theme) {
  if (!colorThemes[theme]) return;

  currentTheme = theme;
  const colors = colorThemes[theme];

  // Create or update the theme style element
  let themeStyle = document.getElementById('theme-styles');
  if (!themeStyle) {
    themeStyle = document.createElement('style');
    themeStyle.id = 'theme-styles';
    document.head.appendChild(themeStyle);
  }

  // Apply the new color scheme
  themeStyle.textContent = `
    :root {
      --primary-color: ${colors.primary};
      --secondary-color: ${colors.secondary};
      --accent-color: ${colors.accent};
      --light-color: ${colors.light};
      --background-color: ${colors.background};
      --shadow-color: ${colors.shadow};
    }

    body {
      background: ${colors.background} !important;
    }

    h1 {
      border-bottom-color: #2D2D2D !important;
    }

    .section {
      border-color: ${colors.light} !important;
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }

    .nav-button {
      background: linear-gradient(135deg, ${colors.primary} 0%, ${colors.secondary} 100%) !important;
      border-color: ${colors.light} !important;
      box-shadow: 0 8px 25px ${colors.shadow} !important;
    }

    .nav-button:hover {
      background: linear-gradient(135deg, ${colors.secondary} 0%, ${colors.primary} 100%) !important;
      box-shadow: 0 12px 35px rgba(0, 0, 0, 0.3) !important;
    }

    .add-meal-form, .quick-add-form {
      border-color: ${colors.light} !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .form-group input, .form-group textarea {
      border-color: ${colors.light} !important;
      box-shadow: 0 2px 10px ${colors.shadow} !important;
    }

    .form-group input:focus, .form-group textarea:focus {
      border-color: #2D2D2D !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .meal-card {
      border-color: ${colors.light} !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .meal-card.custom {
      background: ${colors.background} !important;
    }

    .meal-card:hover {
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }

    .edit-btn {
      background: ${colors.primary} !important;
    }

    .edit-btn:hover {
      background: ${colors.accent} !important;
    }

    .remove-btn {
      background: ${colors.secondary} !important;
    }

    .remove-btn:hover {
      background: ${colors.accent} !important;
    }

    button {
      background: ${colors.primary} !important;
      border-color: ${colors.light} !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    button:hover {
      background: ${colors.accent} !important;
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }

    .btn-generate.week {
      background: linear-gradient(to bottom, #FAF8F5 0%, #F0EBE5 100%) !important;
      color: #2D2D2D !important;
      border: 1.5px solid #F7941D !important;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08) !important;
    }

    .btn-generate.single {
      background: linear-gradient(to bottom, #FAF8F5 0%, #F0EBE5 100%) !important;
      color: #2D2D2D !important;
      border: 1.5px solid #F7941D !important;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08) !important;
    }

    .btn-generate.primary-cta {
      background: #F7941D !important;
      color: white !important;
      box-shadow: 0 4px 12px rgba(247, 148, 29, 0.35) !important;
      border: none !important;
      -webkit-tap-highlight-color: transparent !important;
      -webkit-appearance: none !important;
      transition: none !important;
    }

    .btn-generate.primary-cta:hover,
    .btn-generate.primary-cta:active,
    .btn-generate.primary-cta:focus {
      background: #F7941D !important;
      color: white !important;
      box-shadow: 0 4px 12px rgba(247, 148, 29, 0.35) !important;
      transform: none !important;
      outline: none !important;
    }

    .btn-tertiary {
      background: transparent !important;
      color: #666666 !important;
      border: none !important;
      box-shadow: none !important;
    }

    .btn-secondary-action {
      background: linear-gradient(to bottom, #FAF8F5 0%, #F0EBE5 100%) !important;
      color: #2D2D2D !important;
      border: 1.5px solid #F7941D !important;
      border-radius: 15px !important;
      padding: 10px 20px !important;
      font-size: 16px !important;
      font-weight: 600 !important;
      font-family: 'Quicksand', sans-serif !important;
      cursor: pointer !important;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08) !important;
      transition: all 0.15s ease !important;
      -webkit-tap-highlight-color: transparent !important;
      -webkit-touch-callout: none !important;
      user-select: none !important;
      -webkit-user-select: none !important;
    }

    .btn-secondary-action:hover {
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12) !important;
      transform: translateY(-1px) !important;
    }

    .btn-secondary-action:active,
    .btn-secondary-action:focus {
      transform: translateY(0) !important;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08) !important;
      background: linear-gradient(to bottom, #FAF8F5 0%, #F0EBE5 100%) !important;
      background-color: #FAF8F5 !important;
      outline: none !important;
      -webkit-tap-highlight-color: transparent !important;
    }

    .empty-day-card {
      cursor: pointer !important;
      transition: all 0.15s ease !important;
    }

    .empty-day-card:hover {
      background: #F5F5F5 !important;
    }

    .empty-day-card:active {
      background: #EEEEEE !important;
      transform: scale(0.99) !important;
    }

    .btn-destructive-text {
      background: transparent !important;
      color: #666666 !important;
      border: none !important;
      box-shadow: none !important;
    }

    .btn-destructive-text:hover {
      background: rgba(0, 0, 0, 0.05) !important;
      color: #444444 !important;
    }

    li {
      border-color: ${colors.light} !important;
      box-shadow: 0 2px 8px ${colors.shadow} !important;
    }

    li:hover {
      box-shadow: 0 4px 12px ${colors.shadow} !important;
    }

    .quantity-controls {
      background: rgba(${hexToRgb(colors.primary)}, 0.1) !important;
    }

    .quantity-controls button {
      background: ${colors.primary} !important;
    }

    .price-button {
      background: ${colors.secondary} !important;
    }

    .price-button:hover {
      background: ${colors.accent} !important;
    }

    .price-display {
      background: rgba(${hexToRgb(colors.primary)}, 0.2) !important;
    }

    .price-display:hover {
      background: rgba(${hexToRgb(colors.primary)}, 0.3) !important;
    }

    #total-price {
      background: linear-gradient(135deg, ${colors.primary}, ${colors.secondary}) !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .generated-meals {
      background: transparent !important;
    }
    
    .meals-display {
      background: transparent !important;
    }

    .generated-meals h3 {
      color: #2D2D2D !important;
    }

    .generated-meals ul li {
    }

    .love-button {
      background: linear-gradient(135deg, ${colors.primary}, ${colors.secondary}) !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .love-button:hover {
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }

    .love-modal-content {
      border-color: #2D2D2D !important;
    }

    .price-modal-content, .custom-alert-content {
      border-color: ${colors.light} !important;
    }

    .aisle-tag {
      background: ${colors.secondary} !important;
    }

    .aisle-header {
      background: transparent !important;
      box-shadow: none !important;
      color: #F7941D !important;
    }

    #alert-ok-btn {
      background: linear-gradient(135deg, ${colors.primary}, ${colors.secondary}) !important;
    }

    #alert-ok-btn:hover {
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }
  `;

  // Update theme button states
  document.querySelectorAll('.theme-button').forEach(btn => {
    btn.classList.remove('active');
  });

  // Find and mark the active theme button
  const themeButtons = document.querySelectorAll('.theme-button');
  const themeNames = ['pink', 'blue', 'green', 'yellow'];
  themeButtons.forEach((btn, index) => {
    if (themeNames[index] === theme) {
      btn.classList.add('active');
    }
  });

  // Save theme preference ONLY - don't call saveData which might interfere
  currentTheme = theme;
  localStorage.setItem('colorTheme', theme);
  console.log('🎨 Theme changed to:', theme);
  
  // Update the active theme button in settings
  updateThemeButtonActive();
}

function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? 
    `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}` : 
    '203, 170, 203';
}

function loadTheme() {
  const savedTheme = localStorage.getItem('colorTheme') || 'pink';
  
  // Validate theme exists, default to pink if not
  const themeToUse = (colorThemes[savedTheme]) ? savedTheme : 'pink';
  
  currentTheme = themeToUse;
  localStorage.setItem('colorTheme', themeToUse);
  
  // Create or update the theme style element
  let themeStyle = document.getElementById('theme-styles');
  if (!themeStyle) {
    themeStyle = document.createElement('style');
    themeStyle.id = 'theme-styles';
    document.head.appendChild(themeStyle);
  }
  
  const colors = colorThemes[themeToUse] || colorThemes['pink'];
  
  if (!colors || !colors.primary) {
    console.warn('⚠️ Theme load failed, using pink');
    currentTheme = 'pink';
    return;
  }

  // Apply the new color scheme
  themeStyle.textContent = `
    :root {
      --primary-color: ${colors.primary};
      --secondary-color: ${colors.secondary};
      --accent-color: ${colors.accent};
      --light-color: ${colors.light};
      --background-color: ${colors.background};
      --shadow-color: ${colors.shadow};
    }

    body {
      background: ${colors.background} !important;
    }

    h1 {
      border-bottom-color: #2D2D2D !important;
    }

    .section {
      border-color: ${colors.light} !important;
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }

    .nav-button {
      background: linear-gradient(135deg, ${colors.primary} 0%, ${colors.secondary} 100%) !important;
      border-color: ${colors.light} !important;
      box-shadow: 0 8px 25px ${colors.shadow} !important;
    }

    .nav-button:hover {
      background: linear-gradient(135deg, ${colors.secondary} 0%, ${colors.primary} 100%) !important;
      box-shadow: 0 12px 35px rgba(0, 0, 0, 0.3) !important;
    }

    .add-meal-form, .quick-add-form {
      border-color: ${colors.light} !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .form-group input, .form-group textarea {
      border-color: ${colors.light} !important;
      box-shadow: 0 2px 10px ${colors.shadow} !important;
    }

    .form-group input:focus, .form-group textarea:focus {
      border-color: #2D2D2D !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .meal-card {
      border-color: ${colors.light} !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .meal-card.custom {
      background: ${colors.background} !important;
    }

    .meal-card:hover {
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }

    .edit-btn {
      background: ${colors.primary} !important;
    }

    .edit-btn:hover {
      background: ${colors.accent} !important;
    }

    .remove-btn {
      background: ${colors.secondary} !important;
    }

    .remove-btn:hover {
      background: ${colors.accent} !important;
    }

    button {
      background: ${colors.primary} !important;
      border-color: ${colors.light} !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    button:hover {
      background: ${colors.accent} !important;
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }

    .btn-generate.week {
      background: linear-gradient(to bottom, #FAF8F5 0%, #F0EBE5 100%) !important;
      color: #2D2D2D !important;
      border: 1.5px solid #F7941D !important;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08) !important;
    }

    .btn-generate.single {
      background: linear-gradient(to bottom, #FAF8F5 0%, #F0EBE5 100%) !important;
      color: #2D2D2D !important;
      border: 1.5px solid #F7941D !important;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08) !important;
    }

    .btn-generate.primary-cta {
      background: #F7941D !important;
      color: white !important;
      box-shadow: 0 4px 12px rgba(247, 148, 29, 0.35) !important;
      border: none !important;
      -webkit-tap-highlight-color: transparent !important;
      -webkit-appearance: none !important;
      transition: none !important;
    }

    .btn-generate.primary-cta:hover,
    .btn-generate.primary-cta:active,
    .btn-generate.primary-cta:focus {
      background: #F7941D !important;
      color: white !important;
      box-shadow: 0 4px 12px rgba(247, 148, 29, 0.35) !important;
      transform: none !important;
      outline: none !important;
    }

    .btn-tertiary {
      background: transparent !important;
      color: #666666 !important;
      border: none !important;
      box-shadow: none !important;
    }

    .btn-secondary-action {
      background: linear-gradient(to bottom, #FAF8F5 0%, #F0EBE5 100%) !important;
      color: #2D2D2D !important;
      border: 1.5px solid #F7941D !important;
      border-radius: 15px !important;
      padding: 10px 20px !important;
      font-size: 16px !important;
      font-weight: 600 !important;
      font-family: 'Quicksand', sans-serif !important;
      cursor: pointer !important;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08) !important;
      transition: all 0.15s ease !important;
      -webkit-tap-highlight-color: transparent !important;
      -webkit-touch-callout: none !important;
      user-select: none !important;
      -webkit-user-select: none !important;
    }

    .btn-secondary-action:hover {
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12) !important;
      transform: translateY(-1px) !important;
    }

    .btn-secondary-action:active,
    .btn-secondary-action:focus {
      transform: translateY(0) !important;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08) !important;
      background: linear-gradient(to bottom, #FAF8F5 0%, #F0EBE5 100%) !important;
      background-color: #FAF8F5 !important;
      outline: none !important;
      -webkit-tap-highlight-color: transparent !important;
    }

    .empty-day-card {
      cursor: pointer !important;
      transition: all 0.15s ease !important;
    }

    .empty-day-card:hover {
      background: #F5F5F5 !important;
    }

    .empty-day-card:active {
      background: #EEEEEE !important;
      transform: scale(0.99) !important;
    }

    .btn-destructive-text {
      background: transparent !important;
      color: #666666 !important;
      border: none !important;
      box-shadow: none !important;
    }

    .btn-destructive-text:hover {
      background: rgba(0, 0, 0, 0.05) !important;
      color: #444444 !important;
    }

    li {
      border-color: ${colors.light} !important;
      box-shadow: 0 2px 8px ${colors.shadow} !important;
    }

    li:hover {
      box-shadow: 0 4px 12px ${colors.shadow} !important;
    }

    .quantity-controls {
      background: rgba(${hexToRgb(colors.primary)}, 0.1) !important;
    }

    .quantity-controls button {
      background: ${colors.primary} !important;
    }

    .price-button {
      background: ${colors.secondary} !important;
    }

    .price-button:hover {
      background: ${colors.accent} !important;
    }

    .price-display {
      background: rgba(${hexToRgb(colors.primary)}, 0.2) !important;
    }

    .price-display:hover {
      background: rgba(${hexToRgb(colors.primary)}, 0.3) !important;
    }

    #total-price {
      background: linear-gradient(135deg, ${colors.primary}, ${colors.secondary}) !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .generated-meals {
      background: transparent !important;
    }
    
    .meals-display {
      background: transparent !important;
    }

    .generated-meals h3 {
      color: #2D2D2D !important;
    }

    .generated-meals ul li {
    }

    .love-button {
      background: linear-gradient(135deg, ${colors.primary}, ${colors.secondary}) !important;
      box-shadow: 0 4px 15px ${colors.shadow} !important;
    }

    .love-button:hover {
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }

    .love-modal-content {
      border-color: #2D2D2D !important;
    }

    .price-modal-content, .custom-alert-content {
      border-color: ${colors.light} !important;
    }

    .aisle-tag {
      background: ${colors.secondary} !important;
    }

    .aisle-header {
      background: transparent !important;
      box-shadow: none !important;
      color: #F7941D !important;
    }

    #alert-ok-btn {
      background: linear-gradient(135deg, ${colors.primary}, ${colors.secondary}) !important;
    }

    #alert-ok-btn:hover {
      box-shadow: 0 6px 20px ${colors.shadow} !important;
    }
  `;

  // Update theme button states
  document.querySelectorAll('.theme-button').forEach(btn => {
    btn.classList.remove('active');
  });

  // Find and mark the active theme button
  const themeButtons = document.querySelectorAll('.theme-button');
  const themeNames = ['pink', 'blue', 'green', 'yellow'];
  themeButtons.forEach((btn, index) => {
    if (themeNames[index] === savedTheme) {
      btn.classList.add('active');
    }
  });
}

// ===== MAKE ALL FUNCTIONS AVAILABLE IN GLOBAL SCOPE =====
window.navigateToSection = navigateToSection;
window.generateSingleMeal = generateSingleMeal;
window.generateSingleCustomMeal = generateSingleCustomMeal;
window.generate7DayMealPlan = generate7DayMealPlan;
window.generate7DayCustomMealPlan = generate7DayCustomMealPlan;
window.generateMealPlan = generateMealPlan;
window.generateGroceryListFromMeals = generateGroceryListFromMeals;
window.clearGeneratedMeals = clearGeneratedMeals;
window.rerollMeals = rerollMeals;
window.cancelMeal = cancelMeal;
window.rerollSingleMeal = rerollSingleMeal;
window.restoreMeal = restoreMeal;
window.removeMealIngredientsFromGrocery = removeMealIngredientsFromGrocery;
window.removeLastGenerationFromGrocery = removeLastGenerationFromGrocery;
window.addCustomMeal = addCustomMeal;
window.getSmartPlannerPreference = getSmartPlannerPreference;
window.setSmartPlannerPreference = setSmartPlannerPreference;
window.calculateMealPerishabilityScore = calculateMealPerishabilityScore;
window.showGeneratePlanConfirmModal = showGeneratePlanConfirmModal;

window.showPriceModal = showPriceModal;
window.closePriceModal = closePriceModal;
window.savePrice = savePrice;
window.editPrice = editPrice;
window.deleteMeal = deleteMeal;
window.deleteGroceryItem = deleteGroceryItem;
window.checkOffItem = checkOffItem;
window.updateQuantity = updateQuantity;
window.showCustomAlert = showCustomAlert;
window.closeCustomAlert = closeCustomAlert;
window.showAisleModal = showAisleModal;
window.closeAisleModal = closeAisleModal;
window.saveAisle = saveAisle;
window.clearAllGroceryItems = clearAllGroceryItems;
window.showClearGroceryConfirmModal = showClearGroceryConfirmModal;
window.closeClearGroceryConfirmModal = closeClearGroceryConfirmModal;
window.confirmClearAllGroceryItems = confirmClearAllGroceryItems;
window.showEditMealModal = showEditMealModal;
window.closeEditMealModal = closeEditMealModal;
window.saveEditedMeal = saveEditedMeal;
window.addManualItem = addManualItem;
window.focusGroceryInput = focusGroceryInput;
window.expandGroceryInput = expandGroceryInput;
window.changeColorTheme = changeColorTheme;
window.showAisleManagementModal = showAisleManagementModal;
window.closeAisleManagementModal = closeAisleManagementModal;
window.addNewAisle = addNewAisle;
window.editAisle = editAisle;
window.deleteAisle = deleteAisle;
window.quickAssignAisle = quickAssignAisle;
window.selectAisleSuggestion = selectAisleSuggestion;
window.toggleAisleDropdown = toggleAisleDropdown;
window.showAisleModalForItem = showAisleModalForItem;
window.editAisleForItem = editAisleForItem;
window.checkAndDisplaySavedMealPlan = checkAndDisplaySavedMealPlan;

// ===== SUPABASE FUNCTIONS =====
async function saveGeneratedMealPlan(meals, title) {
  // Mobile-first saving strategy with multiple redundant storage
  try {
    // Save to multiple localStorage keys for redundancy
    const mealData = JSON.stringify(meals);
    const titleData = title;
    const typeData = lastGenerationType;
    const smartPlannerData = lastPlanUsedSmartPlanner;
    
    localStorage.setItem('lastGeneratedMeals', mealData);
    localStorage.setItem('lastGenerationTitle', titleData);
    localStorage.setItem('lastGenerationType', typeData);
    localStorage.setItem('lastPlanUsedSmartPlanner', String(smartPlannerData));
    
    // Additional backup keys for mobile reliability
    localStorage.setItem('backup_lastGeneratedMeals', mealData);
    localStorage.setItem('mealPlan_meals', mealData);
    localStorage.setItem('mealPlan_title', titleData);
    localStorage.setItem('mealPlan_type', typeData);
    localStorage.setItem('mobile_mealPlan', JSON.stringify({
      meals: meals,
      title: title,
      type: typeData,
      usedSmartPlanner: smartPlannerData,
      timestamp: Date.now()
    }));
    
    // Store in global variables for immediate access
    window.lastGeneratedMeals = meals;
    window.lastGenerationTitle = title;
    window.lastGenerationType = lastGenerationType;
    window.lastPlanUsedSmartPlanner = lastPlanUsedSmartPlanner;
    
    // Store in sessionStorage as additional backup
    sessionStorage.setItem('lastGeneratedMeals', mealData);
    sessionStorage.setItem('lastGenerationTitle', titleData);
    sessionStorage.setItem('lastGenerationType', typeData);
    sessionStorage.setItem('lastPlanUsedSmartPlanner', String(smartPlannerData));
    
    console.log('📅 Meal plan saved to multiple storage locations for mobile reliability');
  } catch (error) {
    console.warn('⚠️ Error saving meal plan to localStorage:', error);
  }

  // Then try to save to Supabase as backup
  if (typeof saveWeekPlanToSupabase === 'function') {
    try {
      await saveWeekPlanToSupabase(meals, title);
      console.log('📅 Meal plan saved to Supabase');
    } catch (error) {
      console.warn('⚠️ Error saving meal plan to Supabase:', error);
    }
  }
}

async function addGroceryItemToSupabase(itemName, quantity, price, aisle) {
  if (typeof addGroceryItemToCloud === 'function') {
    try {
      await addGroceryItemToCloud(itemName, quantity, price, aisle);
    } catch (error) {
      console.warn('⚠️ Error adding grocery item to Supabase:', error);
    }
  }
}

async function updateGroceryItemInSupabase(itemName, updates) {
  if (typeof updateGroceryItemInCloud === 'function') {
    try {
      await updateGroceryItemInCloud(itemName, updates);
    } catch (error) {
      console.warn('⚠️ Error updating grocery item in Supabase:', error);
    }
  }
}

async function deleteGroceryItemFromSupabase(itemName) {
  if (typeof deleteGroceryItemFromCloud === 'function') {
    try {
      await deleteGroceryItemFromCloud(itemName);
    } catch (error) {
      console.warn('⚠️ Error deleting grocery item from Supabase:', error);
    }
  }
}

async function checkOffGroceryItemInSupabase(itemName) {
  if (typeof checkOffGroceryItemInCloud === 'function') {
    try {
      await checkOffGroceryItemInCloud(itemName);
    } catch (error) {
      console.warn('⚠️ Error checking off grocery item in Supabase:', error);
    }
  }
}

// ===== ONBOARDING STATE MANAGEMENT =====
let hasCompletedOnboarding = localStorage.getItem('dinnerDashHasLaunched') === 'true';

function initOnboardingState() {
  const onboardingOverlay = document.getElementById('onboarding-overlay');
  const mealsSection = document.getElementById('meals-section');
  
  if (hasCompletedOnboarding) {
    // User has completed onboarding - go straight to Meals
    if (onboardingOverlay) onboardingOverlay.style.display = 'none';
    if (mealsSection) mealsSection.classList.add('active');
  } else {
    // First-time user - show onboarding overlay
    if (onboardingOverlay) onboardingOverlay.style.display = 'flex';
    // Still show Meals behind the overlay so it's ready
    if (mealsSection) mealsSection.classList.add('active');
  }
}

function completeOnboarding() {
  hasCompletedOnboarding = true;
  localStorage.setItem('dinnerDashHasLaunched', 'true');
  
  const onboardingOverlay = document.getElementById('onboarding-overlay');
  
  // Hide onboarding overlay - Meals is already visible behind it
  if (onboardingOverlay) {
    onboardingOverlay.style.display = 'none';
  }
  
  // Ensure we're on Meals section
  navigateToSection('meals-section');
}

function quickActionAddMeal() {
  navigateToSection('meals-section');
  setTimeout(() => {
    const formContainer = document.getElementById('add-meal-form-container');
    if (formContainer && formContainer.classList.contains('form-hidden')) {
      toggleAddMealForm();
    }
  }, 100);
}

function quickActionGenerateMeals() {
  navigateToSection('generator-section');
}

function quickActionViewGroceryList() {
  navigateToSection('grocery-section');
}

function quickActionAddGroceries() {
  navigateToSection('grocery-section');
  setTimeout(() => {
    expandGroceryInput();  // Expand the input bar first
    const groceryInput = document.getElementById('grocery-quick-input');
    if (groceryInput) {
      groceryInput.focus();
    }
  }, 200);
}

window.completeOnboarding = completeOnboarding;
window.quickActionAddMeal = quickActionAddMeal;
window.quickActionGenerateMeals = quickActionGenerateMeals;
window.quickActionViewGroceryList = quickActionViewGroceryList;
window.quickActionAddGroceries = quickActionAddGroceries;

// ===== INITIALIZATION =====
document.addEventListener('DOMContentLoaded', function() {
  // Initialize critical UI components immediately
  initializeApp();
});

// Mobile-specific event listeners for app lifecycle
document.addEventListener('visibilitychange', function() {
  if (!document.hidden) {
    // App became visible again - reload meal plan
    console.log('📱 App became visible, checking meal plan...');
    if (currentSection === 'generator-section') {
      setTimeout(() => {
        loadMobileMealPlan();
      }, 100);
    }
  }
});

window.addEventListener('pageshow', function(event) {
  // Handle mobile back/forward navigation
  if (event.persisted) {
    console.log('📱 Page restored from cache, reloading meal plan...');
    loadMealPlanFromStorage();
    if (currentSection === 'generator-section' && lastGeneratedMeals && lastGeneratedMeals.length > 0) {
      displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
    }
  }
});

window.addEventListener('focus', function() {
  // App regained focus - check meal plan
  console.log('📱 App focused, checking meal plan...');
  if (currentSection === 'generator-section') {
    setTimeout(() => {
      loadMobileMealPlan();
    }, 50);
  }
});

function initializeApp() {
  // Load and apply theme FIRST before anything else
  const savedTheme = localStorage.getItem('colorTheme') || 'pink';
  currentTheme = savedTheme;
  loadTheme();
  
  // Initialize onboarding state (show overlay if first launch)
  initOnboardingState();
  
  // Initialize bottom navigation active state
  updateBottomNavActiveState(currentSection);
  
  // Update FAB visibility for current section
  updateGroceryFabVisibility(currentSection);
  
  // Initialize week start dropdown
  initWeekStartDropdown();
  
  // Load recipes from localStorage
  loadRecipes();
  
  // Seed test meals
  seedTestMeals();
  
  // Load quick add memory before rendering buttons
  loadQuickAddMemory();
  
  // Render personalized quick add buttons
  renderQuickAddButtons();
  
  // Initialize event handlers without blocking
  requestAnimationFrame(() => {
    setupEventHandlers();
  });
  
  // Load data asynchronously in the background
  requestAnimationFrame(() => {
    loadData().then(() => {
      // Re-seed test meals after cloud data loads (cloud may overwrite customMeals)
      seedTestMeals();
      // Only render if we're on the relevant sections
      if (currentSection === 'meals-section') {
        requestAnimationFrame(() => renderMeals());
      }
      if (currentSection === 'grocery-section') {
        requestAnimationFrame(() => {
          renderGroceryList();
          updateTotal();
        });
      }
      
      // Additional check for meal plan persistence when accessing via URL
      setTimeout(() => {
        if (currentSection === 'generator-section' && (!lastGeneratedMeals || lastGeneratedMeals.length === 0)) {
          checkAndDisplaySavedMealPlan();
        }
      }, 1000);
    });
  });
}

function setupEventHandlers() {
  // Form handlers
  const customMealForm = document.getElementById('custom-meal-form');
  if (customMealForm) {
    customMealForm.addEventListener('submit', function(e) {
      e.preventDefault();
      addCustomMeal();
    });
  }

  const manualItemForm = document.getElementById('manual-item-form');
  if (manualItemForm) {
    manualItemForm.addEventListener('submit', function(e) {
      e.preventDefault();
      addManualItem();
    });
  }

  // Input handlers with passive events where possible
  const priceInput = document.getElementById('price-input');
  if (priceInput) {
    priceInput.addEventListener('keypress', function(e) {
      if (e.key === 'Enter') {
        savePrice();
      }
    }, { passive: true });
  }

  // Modal handlers
  setupModalHandlers();
  
  // Edit meal handlers
  setupEditMealHandlers();
  
  // Meal draft auto-save listeners
  setupMealDraftListeners();
}

function setupModalHandlers() {
  const priceModal = document.getElementById('price-modal');
  if (priceModal) {
    priceModal.addEventListener('click', function(e) {
      if (e.target === this) {
        closePriceModal();
      }
    }, { passive: true });
  }

  const customAlertModal = document.getElementById('custom-alert-modal');
  if (customAlertModal) {
    customAlertModal.addEventListener('click', function(e) {
      if (e.target === this) {
        closeCustomAlert();
      }
    }, { passive: true });
  }

  const aisleModal = document.getElementById('aisle-modal');
  if (aisleModal) {
    aisleModal.addEventListener('click', function(e) {
      if (e.target === this) {
        closeAisleModal();
      }
    }, { passive: true });
  }

  const aisleInput = document.getElementById('aisle-input');
  if (aisleInput) {
    aisleInput.addEventListener('keypress', function(e) {
      if (e.key === 'Enter') {
        saveAisle();
      }
    }, { passive: true });
  }
}

function setupEditMealHandlers() {
  const editMealModal = document.getElementById('edit-meal-modal');
  if (editMealModal) {
    editMealModal.addEventListener('click', function(e) {
      if (e.target === this) {
        closeEditMealModal();
      }
    }, { passive: true });
  }

  const editMealNameInput = document.getElementById('edit-meal-name');
  const editMealIngredientsInput = document.getElementById('edit-meal-ingredients');
  
  if (editMealNameInput) {
    editMealNameInput.addEventListener('keypress', function(e) {
      if (e.key === 'Enter') {
        saveEditedMeal();
      }
    }, { passive: true });
  }
  
  if (editMealIngredientsInput) {
    editMealIngredientsInput.addEventListener('keypress', function(e) {
      if (e.key === 'Enter' && e.ctrlKey) {
        saveEditedMeal();
      }
    }, { passive: true });
  }
}

// Function to check and display saved meal plans when navigating to generator section
function checkAndDisplaySavedMealPlan() {
  // Check if we already have meals loaded in memory
  if (lastGeneratedMeals && Array.isArray(lastGeneratedMeals) && lastGeneratedMeals.length > 0) {
    displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
    return true;
  }
  
  // Check global variables
  if (window.lastGeneratedMeals && Array.isArray(window.lastGeneratedMeals) && window.lastGeneratedMeals.length > 0) {
    lastGeneratedMeals = window.lastGeneratedMeals;
    lastGenerationTitle = window.lastGenerationTitle || "Your Saved Meal Plan";
    lastGenerationType = window.lastGenerationType;
    displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
    return true;
  }
  
  // Try loading from localStorage as fallback
  try {
    const savedMeals = localStorage.getItem('lastGeneratedMeals');
    const savedTitle = localStorage.getItem('lastGenerationTitle');
    const savedType = localStorage.getItem('lastGenerationType');
    
    if (savedMeals) {
      const parsedMeals = JSON.parse(savedMeals);
      if (Array.isArray(parsedMeals) && parsedMeals.length > 0) {
        lastGeneratedMeals = parsedMeals;
        // Remove any emoji from saved title
        lastGenerationTitle = (savedTitle || "Your Saved Meal Plan").replace(/🍽️|🍴|📋|💡/g, '').trim() || "Your Saved Meal Plan";
        lastGenerationType = savedType || (parsedMeals.length === 1 ? 'single' : 'week');
        
        // Update global variables
        window.lastGeneratedMeals = lastGeneratedMeals;
        window.lastGenerationTitle = lastGenerationTitle;
        window.lastGenerationType = lastGenerationType;
        
        displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
        return true;
      }
    }
  } catch (e) {
    console.warn('Error loading meal plan from localStorage:', e);
  }
  
  // No saved meal plan found - show empty 7-day plan for first-time users
  lastGeneratedMeals = [null, null, null, null, null, null, null];
  lastGenerationTitle = "Your Meal Plan";
  lastGenerationType = 'week';
  displayGeneratedMeals(lastGeneratedMeals, lastGenerationTitle);
  return true;
}

// ===== SETTINGS DROPDOWN FUNCTIONALITY =====
function toggleSettingsDropdown(event) {
  // Prevent text selection when clicking hamburger menu
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  
  const dropdown = document.getElementById('settings-dropdown');
  if (dropdown) {
    dropdown.classList.toggle('show');
  }
}

function closeSettingsDropdown() {
  const dropdown = document.getElementById('settings-dropdown');
  if (dropdown) {
    dropdown.classList.remove('show');
  }
}

// Close dropdown when clicking outside
document.addEventListener('click', function(event) {
  const settingsContainer = document.querySelector('.settings-container');
  if (settingsContainer && !settingsContainer.contains(event.target)) {
    closeSettingsDropdown();
  }
});

// Update active theme button in settings
function updateThemeButtonActive() {
  const themeOptions = document.querySelectorAll('.theme-option');
  const themeNames = ['pink', 'blue', 'green', 'yellow'];
  
  themeOptions.forEach((btn, index) => {
    btn.classList.remove('active');
    if (themeNames[index] === currentTheme) {
      btn.classList.add('active');
    }
  });
}

// Call this when page loads to highlight the current theme
window.addEventListener('DOMContentLoaded', function() {
  setTimeout(updateThemeButtonActive, 100);
  
  // Prevent text selection on settings button
  const settingsBtn = document.querySelector('.settings-btn');
  if (settingsBtn) {
    settingsBtn.addEventListener('mousedown', function(e) {
      e.preventDefault();
      e.stopPropagation();
      toggleSettingsDropdown(e);
    }, true);
    
    settingsBtn.addEventListener('touchstart', function(e) {
      e.preventDefault();
      e.stopPropagation();
      toggleSettingsDropdown(e);
    }, true);
  }
});

// ===== THEME OPTIONS TOGGLE =====
function toggleThemeOptions() {
  const themeOptions = document.getElementById('theme-options');
  if (themeOptions) {
    themeOptions.classList.toggle('show');
  }
}

// ===== KEEP SETTINGS BUTTON FIXED TO VIEWPORT =====
function keepSettingsButtonFixed() {
  const container = document.getElementById('settings-container');
  if (!container) return;
  
  // Get current scroll position
  const scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
  const scrollX = window.pageXOffset || document.documentElement.scrollLeft || 0;
  
  // Determine position based on view mode
  const isMobile = document.body.classList.contains('mobile-view');
  const topValue = isMobile ? 10 : 20;
  const leftValue = isMobile ? 10 : 20;
  
  // Use absolute positioning relative to viewport by adding scroll offset
  container.style.position = 'absolute !important';
  container.style.top = (scrollY + topValue) + 'px !important';
  container.style.left = (scrollX + leftValue) + 'px !important';
  container.style.transform = 'none !important';
  container.style.zIndex = '10000 !important';
  container.style.width = 'auto !important';
  container.style.margin = '0 !important';
}

// ===== KEEP FLOATING HEART BUTTON FOLLOWING SCROLL =====
function updateFloatingHeartPosition() {
  const heartBtn = document.getElementById('recipe-save-btn');
  if (!heartBtn || heartBtn.style.display === 'none') return;
  
  // Get current scroll position
  const scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
  const scrollX = window.pageXOffset || document.documentElement.scrollLeft || 0;
  
  // Update position to follow scroll - positioned where thumb naturally reaches
  heartBtn.style.position = 'absolute';
  heartBtn.style.top = (scrollY + window.innerHeight - 180) + 'px';
  heartBtn.style.right = 'auto';
  heartBtn.style.left = (scrollX + window.innerWidth - 90) + 'px';
}

// Run on scroll, resize, and load
window.addEventListener('scroll', keepSettingsButtonFixed, { passive: true });
window.addEventListener('scroll', updateFloatingHeartPosition, { passive: true });
window.addEventListener('scroll', updateScrollToBottomButton, { passive: true });
window.addEventListener('resize', keepSettingsButtonFixed);
window.addEventListener('resize', updateFloatingHeartPosition);

// ===== SCROLL TO BOTTOM BUTTON =====
function updateScrollToBottomButton() {
  const btn = document.getElementById('scroll-to-bottom-btn');
  const grocerySection = document.getElementById('grocery-section');
  
  if (!btn || !grocerySection) return;
  
  // Only show on grocery section
  if (!grocerySection.classList.contains('active')) {
    btn.style.display = 'none';
    return;
  }
  
  const scrollTop = window.scrollY || document.documentElement.scrollTop;
  const scrollHeight = document.documentElement.scrollHeight;
  const clientHeight = window.innerHeight;
  
  // Show button if not near bottom (more than 300px from bottom)
  const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
  
  if (distanceFromBottom > 300) {
    btn.style.display = 'flex';
  } else {
    btn.style.display = 'none';
  }
}

function scrollGroceryToBottom() {
  window.scrollTo({
    top: document.documentElement.scrollHeight,
    behavior: 'smooth'
  });
}

window.scrollGroceryToBottom = scrollGroceryToBottom;
window.addEventListener('DOMContentLoaded', function() {
  setTimeout(keepSettingsButtonFixed, 50);
  setTimeout(updateFloatingHeartPosition, 50);
  // Also run it regularly in case of animations or dynamic changes
  setInterval(keepSettingsButtonFixed, 100);
  setInterval(updateFloatingHeartPosition, 100);
});

// ===== RECIPE PHOTO UPLOAD =====
function triggerRecipeUpload() {
  const uploadBtn = document.getElementById('upload-recipe-btn');
  if (uploadBtn) uploadBtn.blur();
  
  // Check if permission was previously denied
  if (photoPermissionState === 'denied') {
    showPermissionDeniedModal('photo');
    return;
  }
  
  // If explanation not shown yet, show it first
  if (!photoExplanationShown) {
    showPhotoPermissionModal();
    return;
  }
  
  // Explanation already shown, proceed directly
  actuallyTriggerRecipeUpload();
}

function actuallyTriggerRecipeUpload() {
  const fileInput = document.getElementById('recipe-photo-input');
  if (fileInput) {
    // Mark as granted when user proceeds (user initiated action = implicit consent on web)
    photoPermissionState = 'granted';
    localStorage.setItem('photoPermissionState', 'granted');
    fileInput.click();
  }
}

async function handleRecipePhotoUpload(event) {
  const files = event.target.files;
  if (!files || files.length === 0) return;
  
  showScanOverlay();
  
  // Hide hamburger menu while in review mode
  const hamburgerBtn = document.querySelector('.settings-btn');
  if (hamburgerBtn) hamburgerBtn.style.display = 'none';
  
  try {
    // Convert all images to base64
    const base64Images = [];
    for (let i = 0; i < files.length; i++) {
      const base64Image = await fileToBase64(files[i]);
      base64Images.push(base64Image);
    }
    
    // Send to backend for extraction (supports multiple images)
    const response = await fetch('/api/extract-recipe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ images: base64Images })
    });
    
    const data = await response.json();
    
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Failed to extract recipe');
    }
    
    console.log('📝 Recipe extracted - notes type:', typeof data.recipe.notes, 'value:', data.recipe.notes);
    
    hideScanOverlay();
    
    const hamburgerBtn2 = document.querySelector('.settings-btn');
    if (hamburgerBtn2) hamburgerBtn2.style.display = '';
    
    prefillAddMealForm(data.recipe);
    
  } catch (error) {
    console.error('Recipe extraction error:', error);
    hideScanOverlay();
    
    const hamburgerBtn2 = document.querySelector('.settings-btn');
    if (hamburgerBtn2) hamburgerBtn2.style.display = '';
    
    showCustomAlert(error.message || 'Failed to extract recipe from photo', 'error', 'Scan Failed');
  }
  
  // Reset file input
  event.target.value = '';
}

let scanProgressInterval = null;

function showScanOverlay() {
  const overlay = document.getElementById('scan-recipe-overlay');
  if (!overlay) return;
  overlay.style.display = 'flex';
  requestAnimationFrame(() => {
    overlay.classList.add('active');
  });
  startScanProgressAnimation();
}

function hideScanOverlay() {
  stopScanProgressAnimation();
  const overlay = document.getElementById('scan-recipe-overlay');
  if (overlay) {
    overlay.classList.remove('active');
    overlay.style.display = 'none';
  }
}

function closeScanOverlay() {
  hideScanOverlay();
}

function startScanProgressAnimation() {
  const progressBar = document.getElementById('scan-progress-bar');
  const step1 = document.getElementById('scan-step-1');
  const step2 = document.getElementById('scan-step-2');
  const step3 = document.getElementById('scan-step-3');
  
  if (!progressBar) return;
  
  step1.className = 'scan-step active';
  step2.className = 'scan-step';
  step3.className = 'scan-step';
  progressBar.style.width = '0%';
  
  let progress = 0;
  scanProgressInterval = setInterval(() => {
    progress += 1;
    if (progress > 90) progress = 90;
    progressBar.style.width = progress + '%';
    
    if (progress >= 30 && !step1.classList.contains('done')) {
      step1.className = 'scan-step done';
      step2.className = 'scan-step active';
    }
    if (progress >= 60 && !step2.classList.contains('done')) {
      step2.className = 'scan-step done';
      step3.className = 'scan-step active';
    }
  }, 200);
}

function stopScanProgressAnimation() {
  if (scanProgressInterval) {
    clearInterval(scanProgressInterval);
    scanProgressInterval = null;
  }
  const progressBar = document.getElementById('scan-progress-bar');
  const step1 = document.getElementById('scan-step-1');
  const step2 = document.getElementById('scan-step-2');
  const step3 = document.getElementById('scan-step-3');
  if (progressBar) progressBar.style.width = '100%';
  if (step1) step1.className = 'scan-step done';
  if (step2) step2.className = 'scan-step done';
  if (step3) step3.className = 'scan-step done';
}

window.closeScanOverlay = closeScanOverlay;

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = (error) => {
      console.error('FileReader error:', error);
      // If file reading fails, it could be a permission/access issue
      // This can happen on iOS/Android when wrapped as native app
      if (error && error.target && error.target.error) {
        const errorName = error.target.error.name;
        if (errorName === 'NotReadableError' || errorName === 'SecurityError') {
          // Mark as denied for future reference
          photoPermissionState = 'denied';
          localStorage.setItem('photoPermissionState', 'denied');
        }
      }
      reject(error);
    };
    reader.readAsDataURL(file);
  });
}

function formatQtyForDisplay(num) {
  if (num === null || num === undefined || isNaN(num)) return '';
  const n = parseFloat(num);
  if (n === 0) return '';
  const wholeNumber = Math.floor(n);
  const decimal = n - wholeNumber;
  const fractions = [
    { decimal: 0.125, display: '⅛' }, { decimal: 0.25, display: '¼' },
    { decimal: 0.33, display: '⅓' }, { decimal: 0.333, display: '⅓' },
    { decimal: 0.375, display: '⅜' }, { decimal: 0.5, display: '½' },
    { decimal: 0.625, display: '⅝' }, { decimal: 0.67, display: '⅔' },
    { decimal: 0.666, display: '⅔' }, { decimal: 0.75, display: '¾' },
    { decimal: 0.875, display: '⅞' }
  ];
  let fractionPart = '';
  for (const f of fractions) {
    if (Math.abs(decimal - f.decimal) < 0.02) { fractionPart = f.display; break; }
  }
  if (fractionPart) {
    return wholeNumber === 0 ? fractionPart : `${wholeNumber} ${fractionPart}`;
  }
  if (Number.isInteger(n)) return n.toString();
  return n.toFixed(2).replace(/\.?0+$/, '');
}

function prefillAddMealForm(recipe) {
  const nameInput = document.getElementById('meal-name-input');
  if (nameInput) nameInput.value = recipe.title || '';

  const cookTimeSelect = document.getElementById('meal-cooktime-select');
  const cookTimeValue = document.getElementById('meal-cooktime-value');
  if (cookTimeSelect && recipe.cookingTime != null) {
    const ct = String(recipe.cookingTime);
    const option = Array.from(cookTimeSelect.options).find(o => o.value === ct);
    if (option) {
      cookTimeSelect.value = ct;
      if (cookTimeValue) cookTimeValue.textContent = option.text;
    } else {
      const newOption = document.createElement('option');
      newOption.value = ct;
      newOption.textContent = recipe.cookingTime + ' mins';
      cookTimeSelect.appendChild(newOption);
      cookTimeSelect.value = ct;
      if (cookTimeValue) cookTimeValue.textContent = newOption.textContent;
    }
  } else {
    if (cookTimeSelect) cookTimeSelect.value = '';
    if (cookTimeValue) cookTimeValue.textContent = '-';
  }

  const servingsSelect = document.getElementById('meal-servings-select');
  const servingsValue = document.getElementById('meal-servings-value');
  const sv = String(recipe.servings || 2);
  if (servingsSelect) {
    const option = Array.from(servingsSelect.options).find(o => o.value === sv);
    if (option) {
      servingsSelect.value = sv;
    } else {
      servingsSelect.value = '2';
    }
  }
  if (servingsValue) servingsValue.textContent = sv;

  mealIngredientChips = (recipe.ingredients || []).map(ing => {
    const qty = ing.quantity ? formatQtyForDisplay(ing.quantity) : '';
    const unit = ing.unit ? ` ${ing.unit}` : '';
    const name = ing.name || '';
    return `${qty}${unit} ${name}`.trim();
  });
  renderIngredientChips();
  updateAddMealSaveState();

  mealInstructionSteps = (recipe.instructions || []).map(step => {
    return step.replace(/^\d+[\.\)\:\-]\s*/, '').trim();
  }).filter(s => s);
  renderInstructionSteps();

  const notesInput = document.getElementById('meal-notes-input');
  if (notesInput) {
    const notesText = Array.isArray(recipe.notes) ? recipe.notes.join('\n') : (recipe.notes || '');
    notesInput.value = notesText;
    setTimeout(() => autoResizeNotesTextarea(), 60);
  }

  localStorage.removeItem('mealFormDraft');

  navigateToSection('add-meal-section');

  setTimeout(() => {
    const container = document.getElementById('instruction-steps');
    if (container) {
      container.querySelectorAll('.step-edit').forEach(ta => autoResizeStepTextarea(ta));
    }
  }, 50);
}

window.prefillAddMealForm = prefillAddMealForm;

function populateRecipeReviewForm(recipe) {
  prefillAddMealForm(recipe);
}

function closeRecipeReviewModal() {
  document.getElementById('recipe-review-modal').style.display = 'none';
  
  // Show hamburger menu again
  const hamburgerBtn = document.querySelector('.settings-btn');
  if (hamburgerBtn) hamburgerBtn.style.display = '';
}

function showRecipeReviewExitConfirm() {
  // Create confirmation overlay
  const overlay = document.createElement('div');
  overlay.id = 'recipe-exit-confirm-overlay';
  overlay.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 10002;';
  
  overlay.innerHTML = `
    <div style="background: white; border-radius: 20px; padding: 25px 30px; max-width: 320px; text-align: center; box-shadow: 0 10px 30px rgba(0,0,0,0.3);">
      <p style="font-size: 16px; color: #2D2D2D; margin-bottom: 20px; font-family: 'Quicksand', sans-serif;">Do you want to save this meal?</p>
      <div style="display: flex; gap: 12px; justify-content: center;">
        <button id="confirm-save-meal-btn" style="background: #F7941D; color: white; border: none; padding: 12px 20px; border-radius: 15px; font-size: 15px; font-weight: 600; cursor: pointer; font-family: 'Quicksand', sans-serif;">Save meal</button>
        <button id="confirm-discard-btn" style="background: transparent !important; color: #2D2D2D !important; border: none !important; padding: 12px 20px; font-size: 15px; font-weight: 600; cursor: pointer; font-family: 'Quicksand', sans-serif; border-radius: 0 !important; box-shadow: none !important;">Discard</button>
      </div>
    </div>
  `;
  
  document.body.appendChild(overlay);
  
  // Handle clicking outside the popup to cancel
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      overlay.remove();
    }
  });
  
  // Handle Save meal button
  document.getElementById('confirm-save-meal-btn').addEventListener('click', async () => {
    overlay.remove();
    await saveReviewedRecipe();
  });
  
  // Handle Discard button
  document.getElementById('confirm-discard-btn').addEventListener('click', () => {
    overlay.remove();
    closeRecipeReviewModal();
  });
}

window.showRecipeReviewExitConfirm = showRecipeReviewExitConfirm;

async function saveReviewedRecipe() {
  const title = document.getElementById('review-recipe-title').value.trim();
  const rawTime = document.getElementById('review-recipe-time').value.trim();
  const cookingTime = rawTime ? parseInt(rawTime) || null : null;
  const servings = parseInt(document.getElementById('review-recipe-servings').value) || 2;
  const ingredientsText = document.getElementById('review-recipe-ingredients').value;
  const instructionsText = document.getElementById('review-recipe-instructions').value;
  const notesText = document.getElementById('review-recipe-notes').value.trim();
  // Split notes by newlines into array, filter empty lines
  const notes = notesText ? notesText.split('\n').map(n => n.trim()).filter(n => n) : [];
  console.log('📝 Saving notes - raw text:', notesText, 'split result:', notes);
  
  if (!title) {
    showCustomAlert('Please enter a recipe name', 'warning');
    return;
  }
  
  const ingredients = ingredientsText.split('\n')
    .filter(line => line.trim())
    .map(line => {
      const parsed = parseIngredientString(line.trim());
      const pQty = (parsed.isFallback && isPantryNoPieceItem(parsed.name)) ? null : parsed.quantity;
      return {
        name: parsed.name,
        quantity: pQty,
        unit: parsed.unit,
        baseQuantity: pQty ? pQty / servings : null
      };
    });
  
  // Parse instructions
  const instructions = instructionsText.split('\n')
    .filter(line => line.trim())
    .map(line => line.trim());
  
  // Create new recipe object
  const newRecipe = createRecipe({
    title: title,
    cookingTime: cookingTime,
    defaultServings: servings,
    ingredients: ingredients,
    instructions: instructions,
    notes: notes,
    saved: false
  });
  
  updateMealCost(newRecipe);
  recipes.push(newRecipe);
  saveRecipes();
  
  const customMeal = {
    id: newRecipe.id,
    name: title,
    ingredients: ingredients.map(ing => ({
      name: ing.name,
      quantity: ing.quantity,
      unit: ing.unit || '',
      baseQuantity: ing.baseQuantity,
      ingredient_key: ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim())
    })),
    instructions: instructions,
    notes: notes,
    cookingTime: cookingTime,
    servings: servings,
    dateAdded: Date.now()
  };
  updateMealCost(customMeal);
  customMeals.push(customMeal);
  localStorage.setItem('customMeals', JSON.stringify(customMeals));
  
  // Close modal and refresh
  closeRecipeReviewModal();
  renderMeals();
  showCustomAlert(`Recipe "${title}" added successfully!`, 'success');
}

window.triggerRecipeUpload = triggerRecipeUpload;
window.actuallyTriggerRecipeUpload = actuallyTriggerRecipeUpload;
window.handleRecipePhotoUpload = handleRecipePhotoUpload;
window.closeRecipeReviewModal = closeRecipeReviewModal;
window.saveReviewedRecipe = saveReviewedRecipe;

// ===== FLOATING ADD BUTTON FUNCTIONS =====
let _savedScrollY = 0;
let _sheetOpen = false;

function lockBodyScroll() {
  _savedScrollY = window.scrollY;
  document.body.style.position = 'fixed';
  document.body.style.top = '-' + _savedScrollY + 'px';
  document.body.style.left = '0';
  document.body.style.right = '0';
  document.body.style.overflow = 'hidden';
}

function unlockBodyScroll() {
  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.left = '';
  document.body.style.right = '';
  document.body.style.overflow = '';
  window.scrollTo(0, _savedScrollY);
}

function updateSheetForViewport() {
  if (!_sheetOpen) return;
  const sheet = document.getElementById('grocery-input-bar');
  if (!sheet) return;
  if (window.visualViewport) {
    var offset = window.innerHeight - (window.visualViewport.height + window.visualViewport.offsetTop);
    if (offset > 0) {
      sheet.style.bottom = offset + 'px';
      sheet.style.paddingBottom = '20px';
    } else {
      sheet.style.bottom = '0px';
      sheet.style.paddingBottom = 'calc(20px + env(safe-area-inset-bottom, 0px))';
    }
  }
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', updateSheetForViewport);
  window.visualViewport.addEventListener('scroll', updateSheetForViewport);
}

function expandGroceryInput() {
  const fab = document.getElementById('grocery-fab');
  const addBar = document.getElementById('grocery-add-bar');
  const inputBar = document.getElementById('grocery-input-bar');
  const input = document.getElementById('grocery-quick-input');
  const overlay = document.getElementById('grocery-input-overlay');
  const settingsBtn = document.querySelector('.settings-btn');
  const scrollBtn = document.getElementById('scroll-to-bottom-btn');
  
  _sheetOpen = true;
  lockBodyScroll();
  if (fab) fab.style.display = 'none';
  if (addBar) addBar.style.display = 'none';
  if (overlay) overlay.classList.add('active');
  if (inputBar) {
    inputBar.classList.add('expanded');
  }
  if (settingsBtn) settingsBtn.style.display = 'none';
  if (scrollBtn) scrollBtn.style.display = 'none';
  if (input) {
    setTimeout(function() { input.focus(); }, 350);
  }
  setTimeout(updateSheetForViewport, 400);
}

function collapseGroceryInput() {
  const fab = document.getElementById('grocery-fab');
  const addBar = document.getElementById('grocery-add-bar');
  const inputBar = document.getElementById('grocery-input-bar');
  const input = document.getElementById('grocery-quick-input');
  const overlay = document.getElementById('grocery-input-overlay');
  const settingsBtn = document.querySelector('.settings-btn');
  
  _sheetOpen = false;
  if (overlay) overlay.classList.remove('active');
  if (inputBar) {
    inputBar.style.transform = '';
    inputBar.style.bottom = '';
    inputBar.style.paddingBottom = '';
    inputBar.classList.remove('expanded');
  }
  if (addBar) addBar.style.display = 'block';
  if (settingsBtn) settingsBtn.style.display = 'flex';
  if (input) {
    input.blur();
    input.value = '';
  }
  
  clearQuickAddSelections();
  updateScrollToBottomButton();
  
  setTimeout(function() {
    unlockBodyScroll();
  }, 350);
}


function handleGroceryInputKey(event) {
  if (event.key === 'Enter') {
    event.preventDefault();
    addQuickGroceryItem();
  } else if (event.key === 'Escape') {
    collapseGroceryInput();
  }
}

function addQuickGroceryItem() {
  const input = document.getElementById('grocery-quick-input');
  const typedItemName = input?.value?.trim();
  
  // Collect all items to add: typed item + selected quick add items
  const itemsToAdd = [];
  
  if (typedItemName) {
    itemsToAdd.push(typedItemName);
  }
  
  // Add all selected quick add items
  for (const item of selectedQuickAddItems) {
    itemsToAdd.push(item);
  }
  
  if (itemsToAdd.length === 0) return;
  
  // Track and add each item
  for (const itemName of itemsToAdd) {
    trackQuickAddItem(itemName);
    addToGroceryList(itemName);
  }
  
  // Save and render
  saveData();
  renderGroceryList();
  
  // Clear input and selections but keep modal open
  if (input) input.value = '';
  clearQuickAddSelections();
  updateInlineAddState();
  
  // Brief checkmark flash inside input
  showInlineAddSuccess();
  
  // Re-focus input to keep keyboard open
  if (input) input.focus();
  
  // Find and highlight the last added item after render
  const lastItem = itemsToAdd[itemsToAdd.length - 1];
  setTimeout(() => {
    const groceryListEl = document.getElementById('grocery-list');
    if (groceryListEl) {
      const items = groceryListEl.querySelectorAll('.simple-grocery-item');
      // Search from the end (most recently added)
      for (let i = items.length - 1; i >= 0; i--) {
        const nameSpan = items[i].querySelector('.grocery-item-name');
        if (nameSpan && nameSpan.textContent.toLowerCase() === lastItem.toLowerCase()) {
          // Highlight the simple-grocery-item div
          items[i].classList.add('item-added-highlight');
          // Scroll to the item (center it on screen)
          items[i].scrollIntoView({ behavior: 'smooth', block: 'center' });
          console.log('✨ Items added:', itemsToAdd.join(', '));
          // Remove highlight after animation completes
          setTimeout(() => {
            items[i].classList.remove('item-added-highlight');
          }, 1500);
          break;
        }
      }
    }
  }, 350);
}

function updateDockedGroceryBtn(sectionId) {
  const btn = document.getElementById('docked-grocery-btn');
  if (!btn) return;
  const section = sectionId || currentSection;
  const meals = window.lastGeneratedMeals || lastGeneratedMeals || [];
  const hasMeals = Array.isArray(meals) && meals.some(m => m != null);
  btn.style.display = (section === 'generator-section' && hasMeals) ? 'block' : 'none';
}

function updateGroceryFabVisibility(sectionId) {
  const fabContainer = document.getElementById('grocery-fab-container');
  const addBar = document.getElementById('grocery-add-bar');
  const inputBar = document.getElementById('grocery-input-bar');
  const overlay = document.getElementById('grocery-input-overlay');
  const bulkActionBar = document.getElementById('bulkActionBar');
  
  if (fabContainer) fabContainer.style.display = 'none';
  
  if (sectionId === 'grocery-section') {
    if (addBar) addBar.style.display = 'block';
    // Reset inline styles on input bar and overlay (let CSS classes control visibility)
    if (inputBar) {
      inputBar.style.display = '';
      inputBar.style.visibility = '';
    }
    if (overlay) {
      overlay.style.display = '';
      overlay.style.visibility = '';
    }
    if (bulkActionBar) {
      bulkActionBar.style.display = '';
      bulkActionBar.style.visibility = '';
    }
  } else {
    // Hide add bar
    if (addBar) addBar.style.display = 'none';
    
    // Forcefully hide input bar
    if (inputBar) {
      inputBar.classList.remove('expanded');
      inputBar.style.display = 'none';
      inputBar.style.visibility = 'hidden';
    }
    
    // Forcefully hide overlay
    if (overlay) {
      overlay.classList.remove('active');
      overlay.style.display = 'none';
      overlay.style.visibility = 'hidden';
    }
    
    // Forcefully hide bulk action bar and exit selection mode
    if (bulkActionBar) {
      bulkActionBar.classList.remove('visible');
      bulkActionBar.style.display = 'none';
      bulkActionBar.style.visibility = 'hidden';
    }
    
    // Exit selection mode when leaving grocery section
    if (isSelectionMode) {
      exitSelectionMode();
    }
  }
}

function updateRecipeBackButtonVisibility(sectionId) {
  const backButtonContainer = document.getElementById('recipe-back-button');
  const addMealBackButton = document.getElementById('add-meal-back-button');
  
  // Hide old separate back buttons - now using header back button
  if (backButtonContainer) {
    backButtonContainer.style.display = 'none';
  }
  
  if (addMealBackButton) {
    addMealBackButton.style.display = 'none';
  }
}

function updateFloatingFavButtonVisibility(sectionId) {
  // Heart is now inline in title row, always visible via CSS - no JS display toggle needed
}

// ===== MEALS FAB AND ACTION SHEET =====
function updateMealsFabVisibility(sectionId) {
  const fabContainer = document.getElementById('meals-fab-container');
  
  if (fabContainer) fabContainer.style.display = 'none';
  if (sectionId !== 'meals-section') {
    // Also close action sheet if open when leaving meals section
    closeMealsActionSheet();
  }
}

function openMealsActionSheet() {
  const overlay = document.getElementById('meals-action-sheet-overlay');
  const sheet = document.getElementById('meals-action-sheet');
  
  if (overlay) overlay.classList.add('active');
  if (sheet) sheet.classList.add('active');
}

function closeMealsActionSheet() {
  const overlay = document.getElementById('meals-action-sheet-overlay');
  const sheet = document.getElementById('meals-action-sheet');
  
  if (overlay) overlay.classList.remove('active');
  if (sheet) sheet.classList.remove('active');
}

function actionAddMealManually() {
  closeMealsActionSheet();
  // Small delay for smooth transition
  setTimeout(() => {
    navigateToSection('add-meal-section');
  }, 150);
}

function actionScanRecipePhoto() {
  closeMealsActionSheet();
  setTimeout(() => {
    openPhotoSourceModal();
  }, 150);
}

function actionPasteRecipe() {
  closeMealsActionSheet();
  setTimeout(() => {
    openPasteRecipeModal();
  }, 150);
}

function openPasteRecipeModal() {
  const ta = document.getElementById('paste-recipe-text');
  if (ta) {
    ta.value = '';
  }
  document.getElementById('paste-recipe-error').style.display = 'none';
  document.getElementById('paste-recipe-loading').style.display = 'none';
  const savePill = document.getElementById('header-save-pill');
  if (savePill) savePill.style.pointerEvents = '';
  navigateToSection('paste-recipe-section');
  updatePasteCreateBtn();
}

function updatePasteCreateBtn() {
  const ta = document.getElementById('paste-recipe-text');
  const savePill = document.getElementById('header-save-pill');
  const addMealText = document.getElementById('add-meal-text');
  if (!savePill || !ta) return;
  const hasText = ta.value.trim().length >= 10;
  if (hasText) {
    savePill.style.color = '#F7941D';
    savePill.style.pointerEvents = '';
    savePill.style.opacity = '1';
    if (addMealText) addMealText.style.color = '#F7941D';
  } else {
    savePill.style.color = '#8E8E93';
    savePill.style.pointerEvents = 'none';
    savePill.style.opacity = '1';
    if (addMealText) addMealText.style.color = '#8E8E93';
  }
}
window.updatePasteCreateBtn = updatePasteCreateBtn;

let pasteRecipeAbortController = null;

function closePasteRecipeSection() {
  if (pasteRecipeAbortController) {
    pasteRecipeAbortController.abort();
    pasteRecipeAbortController = null;
  }
  document.getElementById('paste-recipe-error').style.display = 'none';
  document.getElementById('paste-recipe-loading').style.display = 'none';
  const ta = document.getElementById('paste-recipe-text');
  if (ta) { ta.value = ''; ta.style.height = 'auto'; }
  const savePill = document.getElementById('header-save-pill');
  if (savePill) {
    savePill.style.pointerEvents = '';
    savePill.style.color = '';
    savePill.style.opacity = '';
  }
  const addMealText = document.getElementById('add-meal-text');
  if (addMealText) addMealText.style.color = '';
  const cancelBtn = document.getElementById('header-cancel-btn');
  if (cancelBtn) cancelBtn.style.pointerEvents = '';
  navigateToSection('meals-section');
}

function closePasteRecipeModal() {
  closePasteRecipeSection();
}

async function submitPasteRecipe() {
  const text = document.getElementById('paste-recipe-text').value.trim();
  if (!text || text.length < 10) {
    return;
  }

  if (pasteRecipeAbortController) pasteRecipeAbortController.abort();
  pasteRecipeAbortController = new AbortController();
  const signal = pasteRecipeAbortController.signal;

  document.getElementById('paste-recipe-error').style.display = 'none';
  document.getElementById('paste-recipe-loading').style.display = 'flex';
  const savePill = document.getElementById('header-save-pill');
  if (savePill) savePill.style.pointerEvents = 'none';
  const cancelBtn = document.getElementById('header-cancel-btn');
  if (cancelBtn) cancelBtn.style.pointerEvents = 'none';

  function resetPasteUI() {
    document.getElementById('paste-recipe-loading').style.display = 'none';
    if (savePill) savePill.style.pointerEvents = '';
    if (cancelBtn) cancelBtn.style.pointerEvents = '';
    pasteRecipeAbortController = null;
  }

  try {
    const response = await fetch('/api/parse-recipe-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text }),
      signal: signal
    });

    let data;
    try {
      data = await response.json();
    } catch (e) {
      resetPasteUI();
      document.getElementById('paste-recipe-error').style.display = 'block';
      return;
    }

    if (!response.ok || !data.success) {
      resetPasteUI();
      document.getElementById('paste-recipe-error').style.display = 'block';
      return;
    }

    const recipe = data.recipe;
    if (!recipe.ingredients || recipe.ingredients.length === 0) {
      resetPasteUI();
      document.getElementById('paste-recipe-error').style.display = 'block';
      return;
    }

    resetPasteUI();
    prefillAddMealForm(recipe);

  } catch (error) {
    if (error.name === 'AbortError') return;
    console.error('Error parsing recipe text:', error);
    resetPasteUI();
    document.getElementById('paste-recipe-error').style.display = 'block';
  }
}

window.actionPasteRecipe = actionPasteRecipe;
window.openPasteRecipeModal = openPasteRecipeModal;
window.closePasteRecipeModal = closePasteRecipeModal;
window.closePasteRecipeSection = closePasteRecipeSection;
window.submitPasteRecipe = submitPasteRecipe;

function actionPasteLink() {
  closeMealsActionSheet();
  setTimeout(() => {
    openPasteLinkModal();
  }, 150);
}

function openPasteLinkModal() {
  const modal = document.getElementById('paste-link-modal');
  if (modal) {
    modal.style.display = 'flex';
    document.getElementById('paste-link-url').value = '';
    document.getElementById('paste-link-error').style.display = 'none';
    document.getElementById('paste-link-loading').style.display = 'none';
    document.getElementById('paste-link-buttons').style.display = '';
    const hamburgerBtn = document.querySelector('.settings-btn');
    if (hamburgerBtn) hamburgerBtn.style.display = 'none';
  }
}

function closePasteLinkModal() {
  const modal = document.getElementById('paste-link-modal');
  if (modal) {
    modal.style.display = 'none';
  }
  const hamburgerBtn = document.querySelector('.settings-btn');
  if (hamburgerBtn) hamburgerBtn.style.display = '';
}

async function submitPasteLink() {
  const urlInput = document.getElementById('paste-link-url');
  const url = urlInput.value.trim();
  if (!url) {
    showCustomAlert('Please paste a recipe URL first', 'warning');
    return;
  }

  try {
    new URL(url);
  } catch (e) {
    showCustomAlert('Please enter a valid URL (e.g. https://example.com/recipe)', 'warning');
    return;
  }

  document.getElementById('paste-link-error').style.display = 'none';
  document.getElementById('paste-link-loading').style.display = 'block';
  document.getElementById('paste-link-buttons').style.display = 'none';

  try {
    const response = await fetch('/api/import-recipe-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url })
    });

    let data;
    try {
      data = await response.json();
    } catch (e) {
      document.getElementById('paste-link-loading').style.display = 'none';
      document.getElementById('paste-link-buttons').style.display = '';
      document.getElementById('paste-link-error').style.display = 'block';
      document.getElementById('paste-link-error-msg').textContent = "Couldn't extract a recipe from this link. Try pasting the recipe text instead.";
      return;
    }

    if (!response.ok || !data.success) {
      document.getElementById('paste-link-loading').style.display = 'none';
      document.getElementById('paste-link-buttons').style.display = '';
      document.getElementById('paste-link-error').style.display = 'block';
      if (data.error) {
        document.getElementById('paste-link-error-msg').textContent = data.error;
      }
      return;
    }

    const recipe = data.recipe;
    if (!recipe.ingredients || recipe.ingredients.length === 0) {
      document.getElementById('paste-link-loading').style.display = 'none';
      document.getElementById('paste-link-buttons').style.display = '';
      document.getElementById('paste-link-error').style.display = 'block';
      document.getElementById('paste-link-error-msg').textContent = "Couldn't extract a recipe from this link. Try pasting the recipe text instead.";
      return;
    }

    closePasteLinkModal();
    prefillAddMealForm(recipe);

  } catch (error) {
    console.error('Error importing recipe from URL:', error);
    document.getElementById('paste-link-loading').style.display = 'none';
    document.getElementById('paste-link-buttons').style.display = '';
    document.getElementById('paste-link-error').style.display = 'block';
    document.getElementById('paste-link-error-msg').textContent = "Couldn't extract a recipe from this link. Try pasting the recipe text instead.";
  }
}

window.actionPasteLink = actionPasteLink;
window.openPasteLinkModal = openPasteLinkModal;
window.closePasteLinkModal = closePasteLinkModal;
window.submitPasteLink = submitPasteLink;

function openPhotoSourceModal() {
  const modal = document.getElementById('photo-source-modal');
  if (modal) {
    modal.style.display = 'flex';
    requestAnimationFrame(() => modal.classList.add('active'));
  }
}

function closePhotoSourceModal(event) {
  if (event && event.target && !event.target.classList.contains('photo-source-overlay')) return;
  const modal = document.getElementById('photo-source-modal');
  if (modal) {
    modal.classList.remove('active');
    setTimeout(() => { modal.style.display = 'none'; }, 200);
  }
}

function selectPhotoSource(source) {
  closePhotoSourceModal();
  setTimeout(() => {
    if (source === 'camera') {
      const cameraInput = document.getElementById('recipe-camera-input');
      if (cameraInput) {
        photoPermissionState = 'granted';
        localStorage.setItem('photoPermissionState', 'granted');
        cameraInput.click();
      }
    } else {
      actuallyTriggerRecipeUpload();
    }
  }, 250);
}

// Expose functions to window for onclick handlers
window.openMealsActionSheet = openMealsActionSheet;
window.closeMealsActionSheet = closeMealsActionSheet;
window.actionAddMealManually = actionAddMealManually;
window.actionScanRecipePhoto = actionScanRecipePhoto;
window.openPhotoSourceModal = openPhotoSourceModal;
window.closePhotoSourceModal = closePhotoSourceModal;
window.selectPhotoSource = selectPhotoSource;

// ===== APP HEADER UPDATE =====
function updateAppHeader(sectionId) {
  const headerTitle = document.getElementById('app-header-title');
  const headerBackBtn = document.getElementById('header-back-btn');
  const settingsContainer = document.getElementById('settings-container');
  
  // Define section titles and button visibility
  const sectionConfig = {
    'meals-section': { title: 'Meals', hasInfo: false, hasBack: false },
    'generator-section': { title: 'Planner', hasInfo: false, hasBack: false },
    'grocery-section': { title: 'Groceries', hasInfo: false, hasBack: false },
    'recipe-detail-section': { title: 'Recipe', hasInfo: false, hasBack: false },
    'add-meal-section': { title: 'Add Meal', hasInfo: false, hasBack: true },
    'paste-recipe-section': { title: 'Paste Recipe', hasInfo: false, hasBack: true }
  };
  
  const config = sectionConfig[sectionId] || { title: '', hasInfo: false, hasBack: false };
  
  // Update title
  if (headerTitle) {
    headerTitle.textContent = config.title;
  }
  
  // Update back button
  if (headerBackBtn) {
    headerBackBtn.style.display = (config.hasBack && sectionId !== 'add-meal-section' && sectionId !== 'paste-recipe-section') ? 'flex' : 'none';
  }
  
  const headerCancelBtn = document.getElementById('header-cancel-btn');
  if (headerCancelBtn) {
    headerCancelBtn.style.display = (sectionId === 'add-meal-section' || sectionId === 'paste-recipe-section') ? 'flex' : 'none';
    if (sectionId === 'paste-recipe-section') {
      headerCancelBtn.onclick = function() { closePasteRecipeSection(); };
    } else if (sectionId === 'add-meal-section') {
      headerCancelBtn.onclick = function() { handleAddMealCancel(); };
    }
  }
  
  // Show/hide hamburger menu and save pill based on section
  const isFullPageForm = (sectionId === 'add-meal-section' || sectionId === 'paste-recipe-section');
  const headerSavePill = document.getElementById('header-save-pill');
  if (settingsContainer) {
    settingsContainer.style.visibility = config.hasBack ? 'hidden' : 'visible';
    settingsContainer.style.display = isFullPageForm ? 'none' : '';
  }
  const headerAddMealBtn = document.getElementById('header-add-meal-btn');
  if (headerAddMealBtn) {
    headerAddMealBtn.style.display = (sectionId === 'meals-section') ? 'flex' : 'none';
  }

  if (headerSavePill) {
    headerSavePill.style.display = isFullPageForm ? 'flex' : 'none';
    if (sectionId === 'paste-recipe-section') {
      const addMealText = document.getElementById('add-meal-text');
      if (addMealText) addMealText.textContent = 'Create';
      headerSavePill.onclick = function() { submitPasteRecipe(); };
    } else if (sectionId === 'add-meal-section') {
      const addMealText = document.getElementById('add-meal-text');
      if (addMealText) addMealText.textContent = 'Save';
      headerSavePill.onclick = function() { document.getElementById('custom-meal-form').requestSubmit(); };
      updateAddMealSaveState();
    }
  }
}
window.updateAppHeader = updateAppHeader;

// ===== PLANNER FAB AND ACTION SHEET =====
function updatePlannerFabVisibility(sectionId) {
  const fabContainer = document.getElementById('planner-fab-container');
  
  // FAB is now hidden - Auto-Plan Week button is inline in the planner content
  if (fabContainer) fabContainer.style.display = 'none';
  
  if (sectionId !== 'generator-section') {
    // Close action sheet if open when leaving planner section
    closePlannerActionSheet();
  }
}

function openPlannerActionSheet() {
  const overlay = document.getElementById('planner-action-sheet-overlay');
  const sheet = document.getElementById('planner-action-sheet');
  
  if (overlay) overlay.classList.add('active');
  if (sheet) sheet.classList.add('active');
}

function closePlannerActionSheet() {
  const overlay = document.getElementById('planner-action-sheet-overlay');
  const sheet = document.getElementById('planner-action-sheet');
  
  if (overlay) overlay.classList.remove('active');
  if (sheet) sheet.classList.remove('active');
}

function actionGenerateWeek() {
  closePlannerActionSheet();
  setTimeout(() => {
    showGeneratePlanConfirmModal((smartPlannerEnabled, prefs) => {
      generate7DayMealPlan(smartPlannerEnabled, prefs);
    });
  }, 150);
}

function actionGenerateDay() {
  closePlannerActionSheet();
  // Small delay for smooth transition
  setTimeout(() => {
    generateSingleMeal();
  }, 150);
}

// Expose Planner functions to window for onclick handlers
window.openPlannerActionSheet = openPlannerActionSheet;
window.closePlannerActionSheet = closePlannerActionSheet;
window.actionGenerateWeek = actionGenerateWeek;
window.actionGenerateDay = actionGenerateDay;
window.updatePlannerFabVisibility = updatePlannerFabVisibility;

// Show meals FAB on initial page load if on meals section
document.addEventListener('DOMContentLoaded', function() {
  if (currentSection === 'meals-section') {
    updateMealsFabVisibility('meals-section');
  }
  // Update app header on initial load
  updateAppHeader(currentSection);
});

function addQuickItem(itemName) {
  const input = document.getElementById('grocery-quick-input');
  
  if (input) {
    input.value = itemName;
    addQuickGroceryItem();
    // Close the popup after adding
    collapseGroceryInput();
    
    // Find and highlight the newly added item after render
    setTimeout(() => {
      const groceryList = document.getElementById('grocery-list');
      if (groceryList) {
        const items = groceryList.querySelectorAll('.simple-grocery-item');
        // Search from the end (most recently added)
        for (let i = items.length - 1; i >= 0; i--) {
          const nameSpan = items[i].querySelector('.grocery-item-name');
          if (nameSpan && nameSpan.textContent.toLowerCase() === itemName.toLowerCase()) {
            // Highlight the simple-grocery-item div instead of li
            items[i].classList.add('item-added-highlight');
            // Scroll to the item (center it on screen)
            items[i].scrollIntoView({ behavior: 'smooth', block: 'center' });
            console.log('✨ Item highlighted and scrolled to:', itemName);
            // Remove highlight after animation completes
            setTimeout(() => {
              items[i].classList.remove('item-added-highlight');
            }, 1500);
            break;
          }
        }
      }
    }, 350);
  }
}

window.expandGroceryInput = expandGroceryInput;
window.collapseGroceryInput = collapseGroceryInput;
window.handleGroceryInputKey = handleGroceryInputKey;
window.addQuickGroceryItem = addQuickGroceryItem;
window.addQuickItem = addQuickItem;
window.updateGroceryFabVisibility = updateGroceryFabVisibility;

// ===== PERMISSION HANDLING =====
// Permission states: 'not_requested', 'granted', 'denied'
let micPermissionState = 'not_requested';
localStorage.removeItem('micPermissionState');
let photoPermissionState = localStorage.getItem('photoPermissionState') || 'not_requested';
let photoExplanationShown = localStorage.getItem('photoExplanationShown') === 'true';

// Microphone Permission Modal Functions
function showMicPermissionModal() {
  const modal = document.getElementById('mic-permission-modal');
  if (modal) {
    modal.classList.add('show');
    document.body.classList.add('modal-open');
  }
}

function closeMicPermissionModal() {
  const modal = document.getElementById('mic-permission-modal');
  if (modal) {
    modal.classList.remove('show');
    document.body.classList.remove('modal-open');
  }
}

function proceedWithMicPermission() {
  closeMicPermissionModal();
  // Set state and start voice input
  if (micController.transition('starting')) {
    actuallyStartVoiceInput();
  }
}

// Photo Permission Modal Functions
function showPhotoPermissionModal() {
  const modal = document.getElementById('photo-permission-modal');
  if (modal) {
    modal.classList.add('show');
    document.body.classList.add('modal-open');
  }
}

function closePhotoPermissionModal() {
  const modal = document.getElementById('photo-permission-modal');
  if (modal) {
    modal.classList.remove('show');
    document.body.classList.remove('modal-open');
  }
}

function proceedWithPhotoPermission() {
  closePhotoPermissionModal();
  // Mark explanation as shown
  photoExplanationShown = true;
  localStorage.setItem('photoExplanationShown', 'true');
  // Now trigger file picker
  actuallyTriggerRecipeUpload();
}

// Permission Denied Modal Functions
function showPermissionDeniedModal(type) {
  const modal = document.getElementById('permission-denied-modal');
  const title = document.getElementById('permission-denied-title');
  const message = document.getElementById('permission-denied-message');
  const note = document.getElementById('permission-denied-note');
  
  if (modal) {
    if (type === 'microphone') {
      title.textContent = 'Microphone Access Denied';
      message.textContent = 'Voice input requires microphone access to work.';
      note.textContent = 'You can still add items manually using the text input, or enable microphone access in your device settings.';
    } else if (type === 'photo') {
      title.textContent = 'Photo Access Issue';
      message.textContent = 'Unable to access your photos.';
      note.textContent = 'You can create meals manually, or enable photo access in your device settings.';
    }
    modal.classList.add('show');
    document.body.classList.add('modal-open');
  }
}

function closePermissionDeniedModal() {
  const modal = document.getElementById('permission-denied-modal');
  if (modal) {
    modal.classList.remove('show');
    document.body.classList.remove('modal-open');
  }
}

// Export permission functions
window.showMicPermissionModal = showMicPermissionModal;
window.closeMicPermissionModal = closeMicPermissionModal;
window.proceedWithMicPermission = proceedWithMicPermission;
window.showPhotoPermissionModal = showPhotoPermissionModal;
window.closePhotoPermissionModal = closePhotoPermissionModal;
window.proceedWithPhotoPermission = proceedWithPhotoPermission;
window.showPermissionDeniedModal = showPermissionDeniedModal;
window.closePermissionDeniedModal = closePermissionDeniedModal;

// ===== VOICE INPUT FOR GROCERY LIST =====
// Unified state machine: 'idle' | 'starting' | 'recording' | 'processing'
const micController = {
  state: 'idle',
  sessionToken: 0,
  recognition: null,
  mediaRecorder: null,
  mediaStream: null,
  audioChunks: [],
  overlayTimeouts: [],
  audioContext: null,
  overlayClicksEnabled: false,
  
  // State transition with validation
  transition(newState, token) {
    if (token !== undefined && token !== this.sessionToken) {
      console.log('🎤 Ignoring stale session transition');
      return false;
    }
    const validTransitions = {
      'idle': ['starting'],
      'starting': ['recording', 'idle'],
      'recording': ['processing', 'idle'],
      'processing': ['idle']
    };
    if (!validTransitions[this.state]?.includes(newState)) {
      console.log(`🎤 Invalid transition: ${this.state} → ${newState}`);
      return false;
    }
    console.log(`🎤 State: ${this.state} → ${newState}`);
    this.state = newState;
    return true;
  },
  
  // Get current session token
  getToken() {
    return this.sessionToken;
  },
  
  // Start new session
  newSession() {
    this.sessionToken++;
    return this.sessionToken;
  },
  
  // Clear all overlay timeouts
  clearOverlayTimeouts() {
    this.overlayTimeouts.forEach(t => clearTimeout(t));
    this.overlayTimeouts = [];
  },
  
  // Add timeout to track
  addTimeout(t) {
    this.overlayTimeouts.push(t);
  },
  
  // Full reset to idle state
  reset() {
    console.log('🎤 Full reset');
    this.state = 'idle';
    this.overlayClicksEnabled = false;
    this.clearOverlayTimeouts();
    
    // Clean up recognition
    if (this.recognition) {
      try {
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        this.recognition.onstart = null;
        this.recognition.abort();
      } catch (e) {}
      this.recognition = null;
    }
    
    // Clean up MediaRecorder and release tracks
    if (this.mediaRecorder) {
      try {
        if (this.mediaRecorder.state === 'recording') {
          this.mediaRecorder.stop();
        }
      } catch (e) {}
      this.mediaRecorder.ondataavailable = null;
      this.mediaRecorder.onstop = null;
      this.mediaRecorder.onerror = null;
      this.mediaRecorder = null;
    }
    
    // Release media stream tracks
    if (this.mediaStream) {
      try {
        this.mediaStream.getTracks().forEach(track => track.stop());
      } catch (e) {}
      this.mediaStream = null;
    }
    
    this.audioChunks = [];
    
    // Update UI
    const micBtn = document.getElementById('grocery-mic-inline');
    if (micBtn) micBtn.classList.remove('listening');
  }
};

// Shared AudioContext (initialized on first user gesture)
async function ensureMicAudioContext() {
  if (!micController.audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      micController.audioContext = new AudioContextClass();
    }
  }
  if (micController.audioContext && micController.audioContext.state === 'suspended') {
    try {
      await micController.audioContext.resume();
    } catch (e) {}
  }
  return micController.audioContext;
}

// Mic sound effects (async to ensure context is ready)
async function playMicStartSound() {
  try {
    const ctx = await ensureMicAudioContext();
    if (!ctx) return;
    
    const now = ctx.currentTime;
    
    // Rising beep sound (two quick ascending tones)
    [440, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      
      const start = now + (i * 0.08);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.02);
      gain.gain.linearRampToValueAtTime(0, start + 0.1);
      
      osc.start(start);
      osc.stop(start + 0.12);
    });
  } catch (e) {
    console.log('Mic start sound error:', e);
  }
}

async function playMicStopSound() {
  try {
    const ctx = await ensureMicAudioContext();
    console.log('🔊 playMicStopSound - ctx:', ctx ? ctx.state : 'null');
    if (!ctx) return;
    
    const now = ctx.currentTime;
    
    // Descending beep sound (two quick descending tones) - louder for clarity
    [880, 440].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      
      const start = now + (i * 0.08);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.25, start + 0.02);
      gain.gain.linearRampToValueAtTime(0, start + 0.1);
      
      osc.start(start);
      osc.stop(start + 0.12);
    });
  } catch (e) {
    console.log('Mic stop sound error:', e);
  }
}

// Detect if we should use fallback recording (Safari or when SR fails)
function isSafari() {
  const ua = navigator.userAgent.toLowerCase();
  return ua.includes('safari') && !ua.includes('chrome') && !ua.includes('chromium');
}

function isReplitPreview() {
  const host = location.hostname.toLowerCase();
  return host.includes('replit.dev') || host.includes('replit.app') || host.includes('repl.co');
}

function shouldUseFallbackRecording() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  return !SR || isSafari() || isReplitPreview();
}

// Main entry point - handles pointer events properly
function startVoiceInput(event) {
  // CRITICAL: Stop event propagation on all event types (touch + click)
  if (event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    event.preventDefault();
  }
  
  // Initialize AudioContext on user gesture (required for Safari)
  ensureMicAudioContext();
  
  // State machine check
  if (micController.state === 'starting' || micController.state === 'processing') {
    console.log('🎤 Ignoring tap during', micController.state);
    return;
  }
  
  // If recording, stop it
  if (micController.state === 'recording') {
    console.log('🎤 Stopping recording');
    stopMicRecording();
    return;
  }
  
  // Check permission state
  if (micPermissionState === 'denied') {
    showPermissionDeniedModal('microphone');
    return;
  }
  
  if (micPermissionState === 'not_requested') {
    showMicPermissionModal();
    return;
  }
  
  // Start new session
  if (!micController.transition('starting')) {
    return;
  }
  
  actuallyStartVoiceInput();
}

function actuallyStartVoiceInput() {
  const micBtn = document.getElementById('grocery-mic-inline');
  collapseGroceryInput();
  const sessionToken = micController.newSession();
  
  // Use fallback recording for Safari or when SpeechRecognition is unavailable
  if (shouldUseFallbackRecording()) {
    startFallbackRecording(sessionToken);
    return;
  }
  
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    startFallbackRecording(sessionToken);
    return;
  }
  
  // Create recognition instance
  const recognition = new SpeechRecognition();
  micController.recognition = recognition;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'en-US';
  
  let speechDetected = false;
  let recognitionTimedOut = false;
  let hasEnded = false;
  let accumulatedTranscript = '';
  let silenceTimeout = null;
  
  // Timeout fallback - if no speech detected after 8 seconds, try fallback recording
  const fallbackTimeout = setTimeout(() => {
    if (sessionToken !== micController.getToken()) return;
    if (micController.state === 'recording' && !speechDetected) {
      recognitionTimedOut = true;
      console.log('🎤 SpeechRecognition timeout, falling back to recording');
      try { recognition.abort(); } catch (e) {}
      finishMicSession(sessionToken);
      setTimeout(() => {
        if (micController.state === 'idle') {
          micController.transition('starting');
          startFallbackRecording(micController.newSession());
        }
      }, 100);
    }
  }, 8000);
  
  recognition.onresult = function(event) {
    if (sessionToken !== micController.getToken()) return;
    speechDetected = true;
    clearTimeout(fallbackTimeout);
    
    let interimTranscript = '';
    let finalTranscript = '';
    
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += transcript;
      } else {
        interimTranscript += transcript;
      }
    }
    
    // Accumulate final transcripts as user keeps talking
    if (finalTranscript) {
      accumulatedTranscript += (accumulatedTranscript ? ', ' : '') + finalTranscript.trim();
      console.log('🎤 Accumulated:', accumulatedTranscript);
    }
    
    // Update live transcription display
    const liveText = document.getElementById('voice-live-text');
    if (liveText) {
      const displayText = accumulatedTranscript + (interimTranscript ? (accumulatedTranscript ? ', ' : '') + interimTranscript : '');
      liveText.textContent = displayText || 'Listening...';
    }
    
    // Reset silence timer - process after 3 seconds of silence
    if (silenceTimeout) clearTimeout(silenceTimeout);
    silenceTimeout = setTimeout(() => {
      if (sessionToken !== micController.getToken()) return;
      if (accumulatedTranscript && micController.state === 'recording') {
        console.log('🎤 Silence detected, processing accumulated input');
        try { recognition.stop(); } catch (e) {}
        processVoiceInput(accumulatedTranscript);
        accumulatedTranscript = '';
      }
    }, 3000);
  };
  
  recognition.onerror = function(event) {
    if (sessionToken !== micController.getToken()) return;
    console.log('🎤 Voice error:', event.error);
    clearTimeout(fallbackTimeout);
    
    // Don't call stop on aborted - it's already stopped
    if (event.error !== 'aborted') {
      try { recognition.abort(); } catch (e) {}
    }
    
    if (event.error === 'not-allowed') {
      micPermissionState = 'denied';
      localStorage.setItem('micPermissionState', 'denied');
      finishMicSession(sessionToken);
      showPermissionDeniedModal('microphone');
    } else if (event.error === 'no-speech') {
      finishMicSession(sessionToken);
    } else if (event.error === 'audio-capture') {
      finishMicSession(sessionToken);
      showCustomAlert('No microphone found. Please check your device.', 'warning', 'No Microphone');
    } else if (event.error === 'aborted') {
      // Already handled, just finish
      if (!hasEnded) finishMicSession(sessionToken);
    } else {
      finishMicSession(sessionToken);
      console.log('🎤 Falling back to recording due to error');
      setTimeout(() => {
        if (micController.state === 'idle') {
          micController.transition('starting');
          startFallbackRecording(micController.newSession());
        }
      }, 100);
    }
  };
  
  recognition.onstart = function() {
    if (sessionToken !== micController.getToken()) return;
    micPermissionState = 'granted';
    localStorage.setItem('micPermissionState', 'granted');
    console.log('🎤 Microphone permission granted');
    
    // Now transition to recording
    micController.transition('recording', sessionToken);
  };
  
  recognition.onend = function() {
    if (sessionToken !== micController.getToken()) return;
    hasEnded = true;
    clearTimeout(fallbackTimeout);
    if (silenceTimeout) clearTimeout(silenceTimeout);
    // Process any remaining accumulated transcript when recognition ends
    if (accumulatedTranscript) {
      console.log('🎤 Recognition ended, processing remaining:', accumulatedTranscript);
      processVoiceInput(accumulatedTranscript);
      accumulatedTranscript = '';
    }
    finishMicSession(sessionToken);
  };
  
  // Start UI immediately
  playMicStartSound();
  showMicOverlay(false);
  if (micBtn) micBtn.classList.add('listening');
  
  try {
    recognition.start();
  } catch (e) {
    console.log('🎤 Recognition start error:', e);
    finishMicSession(sessionToken);
  }
}

// Fallback recording for Safari and browsers where SpeechRecognition fails
async function startFallbackRecording(sessionToken) {
  const micBtn = document.getElementById('grocery-mic-inline');
  
  try {
    // Request microphone access - must be in user gesture handler
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    
    // Check if session is still valid
    if (sessionToken !== micController.getToken()) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    
    // Store stream for cleanup
    micController.mediaStream = stream;
    
    // Permission granted
    micPermissionState = 'granted';
    localStorage.setItem('micPermissionState', 'granted');
    
    // Start recording
    micController.audioChunks = [];
    
    // Track recording start time for duration calculation
    let recordingStartTime = Date.now();
    
    // Try MIME types in order of Safari compatibility (mp4/m4a first for Safari)
    let mimeType = '';
    let fileExtension = 'webm';
    
    const mimeOptions = [
      { mime: 'audio/mp4', ext: 'm4a' },
      { mime: 'audio/aac', ext: 'aac' },
      { mime: 'audio/mpeg', ext: 'mp3' },
      { mime: 'audio/webm', ext: 'webm' },
      { mime: 'audio/webm;codecs=opus', ext: 'webm' },
      { mime: 'audio/ogg', ext: 'ogg' }
    ];
    
    for (const opt of mimeOptions) {
      if (MediaRecorder.isTypeSupported(opt.mime)) {
        mimeType = opt.mime;
        fileExtension = opt.ext;
        console.log('🎤 Selected MIME type:', mimeType);
        break;
      }
    }
    
    const options = mimeType ? { mimeType } : {};
    const mediaRecorder = new MediaRecorder(stream, options);
    micController.mediaRecorder = mediaRecorder;
    
    // Log the actual MIME type being used
    console.log('🎤 MediaRecorder created with mimeType:', mediaRecorder.mimeType);
    
    mediaRecorder.ondataavailable = function(event) {
      if (sessionToken !== micController.getToken()) return;
      if (event.data.size > 0) {
        micController.audioChunks.push(event.data);
      }
    };
    
    mediaRecorder.onstop = async function() {
      if (sessionToken !== micController.getToken()) return;
      
      // Transition to processing
      micController.transition('processing', sessionToken);
      
      // Stop all tracks to release microphone
      stream.getTracks().forEach(track => track.stop());
      micController.mediaStream = null;
      
      if (micController.audioChunks.length === 0) {
        finishMicSession(sessionToken);
        return;
      }
      
      const actualMimeType = mediaRecorder.mimeType || mimeType || 'audio/webm';
      const audioBlob = new Blob(micController.audioChunks, { type: actualMimeType });
      
      // Update UI to show processing
      const liveText = document.getElementById('voice-live-text');
      if (liveText) {
        liveText.textContent = 'Processing...';
      }
      
      // Determine correct file extension based on actual MIME type
      let uploadExt = fileExtension;
      if (actualMimeType.includes('mp4') || actualMimeType.includes('m4a')) {
        uploadExt = 'm4a';
      } else if (actualMimeType.includes('mpeg') || actualMimeType.includes('mp3')) {
        uploadExt = 'mp3';
      } else if (actualMimeType.includes('webm')) {
        uploadExt = 'webm';
      } else if (actualMimeType.includes('ogg')) {
        uploadExt = 'ogg';
      } else if (actualMimeType.includes('aac')) {
        uploadExt = 'aac';
      }
      
      const filename = `recording.${uploadExt}`;
      console.log('🎤 Uploading as:', filename, 'size:', audioBlob.size);
      
      // Send to server for transcription
      try {
        const formData = new FormData();
        formData.append('audio', audioBlob, filename);
        
        const response = await fetch('/api/transcribe', {
          method: 'POST',
          body: formData
        });
        
        const result = await response.json();
        
        // Check session still valid before processing
        if (sessionToken !== micController.getToken()) return;
        
        finishMicSession(sessionToken);
        
        if (result.transcript && result.transcript.trim()) {
          processVoiceInput(result.transcript);
        }
      } catch (error) {
        console.error('Transcription error:', error);
        if (sessionToken === micController.getToken()) {
          finishMicSession(sessionToken);
          showCustomAlert('Voice transcription failed. Please try again.', 'warning', 'Error');
        }
      }
    };
    
    mediaRecorder.onerror = function(event) {
      if (sessionToken !== micController.getToken()) return;
      console.error('MediaRecorder error:', event.error);
      stream.getTracks().forEach(track => track.stop());
      micController.mediaStream = null;
      finishMicSession(sessionToken);
      showCustomAlert('Recording failed. Please try again.', 'warning', 'Error');
    };
    
    // Wait for recorder to be ready
    mediaRecorder.onstart = function() {
      if (sessionToken !== micController.getToken()) return;
      micController.transition('recording', sessionToken);
      console.log('🎤 Started fallback recording');
    };
    
    // Start UI immediately
    playMicStartSound();
    showMicOverlay(true);
    if (micBtn) micBtn.classList.add('listening');
    
    mediaRecorder.start();
    
    // Auto-stop after 10 seconds max
    const autoStopTimeout = setTimeout(() => {
      if (sessionToken === micController.getToken() && 
          micController.mediaRecorder && 
          micController.mediaRecorder.state === 'recording') {
        micController.mediaRecorder.stop();
      }
    }, 10000);
    micController.addTimeout(autoStopTimeout);
    
  } catch (error) {
    console.error('Microphone access error:', error);
    finishMicSession(sessionToken);
    
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      micPermissionState = 'denied';
      localStorage.setItem('micPermissionState', 'denied');
      showPermissionDeniedModal('microphone');
    } else if (error.name === 'NotFoundError') {
      showCustomAlert('No microphone found. Please check your device.', 'warning', 'No Microphone');
    } else {
      showCustomAlert('Could not access microphone. Please try again.', 'warning', 'Error');
    }
  }
}

// Stop recording (called from overlay tap or mic button tap)
function stopMicRecording() {
  console.log('🎤 stopMicRecording called, state:', micController.state);
  
  if (micController.recognition) {
    try { micController.recognition.stop(); } catch (e) {}
  }
  if (micController.mediaRecorder && micController.mediaRecorder.state === 'recording') {
    try { micController.mediaRecorder.stop(); } catch (e) {}
  }
}

// Finish mic session - reset state and hide overlay
async function finishMicSession(sessionToken) {
  // Only finish if this is the current session
  if (sessionToken !== undefined && sessionToken !== micController.getToken()) {
    console.log('🎤 Ignoring stale session finish');
    return;
  }
  
  console.log('🎤 Finishing session');
  
  // Play stop sound and wait for it to start before cleanup
  await playMicStopSound();
  
  // Hide overlay
  hideMicOverlay();
  
  // Full cleanup
  micController.reset();
}

// Track when overlay was opened to prevent immediate closing
let micOverlayOpenTime = 0;

function stopMicFromOverlay(event) {
  if (event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    event.preventDefault();
  }
  
  // Only allow stopping if overlay clicks are enabled and in recording state
  if (!micController.overlayClicksEnabled) {
    console.log('🎤 Overlay clicks not enabled yet');
    return;
  }
  
  if (micController.state !== 'recording') {
    console.log('🎤 Not in recording state, ignoring overlay tap');
    return;
  }
  
  // Additional time check as backup
  if (Date.now() - micOverlayOpenTime < 600) {
    console.log('🎤 Too soon after overlay open');
    return;
  }
  
  console.log('🎤 Stopping from overlay');
  stopMicRecording();
}

function showMicOverlay(isRecordingMode = false) {
  micOverlayOpenTime = Date.now();
  micController.overlayClicksEnabled = false;
  micController.clearOverlayTimeouts();
  
  // Enable click handlers after a delay (prevents touch event bubbling)
  const enableTimeout = setTimeout(() => {
    micController.overlayClicksEnabled = true;
    console.log('🎤 Overlay clicks now enabled');
  }, 700);
  micController.addTimeout(enableTimeout);
  
  // Create or reuse overlay
  let overlay = document.getElementById('mic-listening-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'mic-listening-overlay';
    overlay.className = 'mic-listening-overlay';
    document.body.appendChild(overlay);
  }
  
  // Remove old handlers and set new ones using event attributes (cleaner)
  overlay.onclick = null;
  overlay.ontouchend = null;
  overlay.onpointerup = null;
  
  // Use pointerup for better cross-browser handling
  overlay.addEventListener('pointerup', stopMicFromOverlay, { passive: false, capture: true });
  
  // Create or reuse expanded mic
  let expandedMic = document.getElementById('mic-expanded');
  if (!expandedMic) {
    expandedMic = document.createElement('div');
    expandedMic.id = 'mic-expanded';
    expandedMic.className = 'grocery-mic-expanded';
    document.body.appendChild(expandedMic);
  }
  
  // Set content based on mode
  const listeningText = isRecordingMode ? 'Recording...' : 'Listening...';
  const hintText = isRecordingMode ? 'Tap to stop' : 'Listening...';
  expandedMic.innerHTML = `
    <p id="voice-live-text" class="voice-live-text">${listeningText}</p>
    <svg viewBox="0 0 24 24" width="50" height="50">
      <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" fill="white"/>
      <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" fill="white"/>
    </svg>
    <p class="mic-hint">${hintText}</p>
  `;
  
  // Remove old handlers
  expandedMic.onclick = null;
  expandedMic.ontouchend = null;
  expandedMic.onpointerup = null;
  
  // Use pointerup for cross-browser handling
  expandedMic.addEventListener('pointerup', stopMicFromOverlay, { passive: false, capture: true });
  
  // Animate in
  const animateTimeout = setTimeout(() => {
    overlay.classList.add('active');
    expandedMic.classList.add('active');
  }, 10);
  micController.addTimeout(animateTimeout);
}

function hideMicOverlay() {
  const overlay = document.getElementById('mic-listening-overlay');
  const expandedMic = document.getElementById('mic-expanded');
  
  // Clear all pending timeouts
  micController.clearOverlayTimeouts();
  micController.overlayClicksEnabled = false;
  
  if (expandedMic) {
    expandedMic.classList.remove('active');
    expandedMic.classList.add('hiding');
    // Remove event listeners
    expandedMic.replaceWith(expandedMic.cloneNode(true));
  }
  
  if (overlay) {
    overlay.classList.remove('active');
    // Remove event listeners
    overlay.replaceWith(overlay.cloneNode(true));
  }
  
  // Remove elements after animation
  const cleanupTimeout = setTimeout(() => {
    const mic = document.getElementById('mic-expanded');
    const ov = document.getElementById('mic-listening-overlay');
    if (mic) {
      mic.classList.remove('hiding');
      mic.remove();
    }
    if (ov) {
      ov.remove();
    }
  }, 400);
  // Don't track this timeout since we're already hiding
}

function processVoiceInput(transcript) {
  // Parse items from speech - split by comma, "and", period, or newline
  let items = transcript
    .toLowerCase()
    .replace(/\band\b/g, ',')
    .replace(/\./g, ',')
    .split(',')
    .map(item => item.trim())
    .filter(item => item.length > 0);
  
  if (items.length === 0) {
    console.log('🎤 No items detected');
    return;
  }
  
  console.log('🎤 Parsed items:', items);
  
  let addedItems = [];
  items.forEach(itemName => {
    const formattedName = itemName
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
    
    addToGroceryList(formattedName, { fromVoice: true });
    addedItems.push(formattedName);
  });
  
  // Save and render
  saveData();
  renderGroceryList();
  
  // Show confirmation popup with added items
  if (addedItems.length > 0) {
    showVoiceConfirmation(addedItems);
    
    // Scroll to and highlight last added item (same as quick-add behavior)
    const lastItem = addedItems[addedItems.length - 1];
    setTimeout(() => {
      const groceryListEl = document.getElementById('grocery-list');
      if (!groceryListEl) return;
      
      const itemDivs = groceryListEl.querySelectorAll('.simple-grocery-item');
      for (let i = itemDivs.length - 1; i >= 0; i--) {
        const nameEl = itemDivs[i].querySelector('.grocery-item-name');
        if (nameEl && nameEl.textContent.toLowerCase() === lastItem.toLowerCase()) {
          itemDivs[i].scrollIntoView({ behavior: 'smooth', block: 'center' });
          itemDivs[i].classList.add('item-added-highlight');
          setTimeout(() => {
            itemDivs[i].classList.remove('item-added-highlight');
          }, 1500);
          console.log('✨ Voice item highlighted:', lastItem);
          break;
        }
      }
    }, 350);
  }
  
  console.log('🎤 Added items:', addedItems);
}

function showVoiceConfirmation(items) {
  const existingOverlay = document.getElementById('voice-confirm-overlay');
  if (existingOverlay) existingOverlay.remove();
  
  const overlay = document.createElement('div');
  overlay.id = 'voice-confirm-overlay';
  overlay.className = 'voice-confirm-overlay';
  overlay.addEventListener('touchmove', function(e) {
    const itemsList = overlay.querySelector('.voice-confirm-items');
    if (itemsList && itemsList.contains(e.target)) return;
    e.preventDefault();
  }, { passive: false });
  
  const popup = document.createElement('div');
  popup.id = 'voice-confirm-popup';
  popup.className = 'voice-confirm-popup';
  
  const itemList = items.map(item => `<li>${item}</li>`).join('');
  
  popup.innerHTML = `
    <div class="voice-confirm-header">
      <span class="voice-confirm-icon">&#10003;</span>
      <span>Added to list</span>
    </div>
    <ul class="voice-confirm-items">${itemList}</ul>
    <button class="voice-confirm-close" onclick="closeVoiceConfirmation()">OK</button>
  `;
  
  overlay.appendChild(popup);
  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';
}

function closeVoiceConfirmation() {
  const overlay = document.getElementById('voice-confirm-overlay');
  if (overlay) {
    const popup = overlay.querySelector('.voice-confirm-popup');
    if (popup) popup.classList.add('hiding');
    overlay.classList.add('hiding');
    setTimeout(() => {
      overlay.remove();
    }, 300);
  }
  document.body.style.overflow = '';
}

window.closeVoiceConfirmation = closeVoiceConfirmation;

window.startVoiceInput = startVoiceInput;

// ===== EDIT GROCERY ITEM MODAL FUNCTIONS =====
let editingGroceryItemName = null;

function openEditGroceryModal(itemName, event) {
  // In selection mode, don't open edit modal - let the selection handler work
  if (isSelectionMode) {
    return;
  }
  
  const modal = document.getElementById('edit-grocery-modal');
  const nameInput = document.getElementById('edit-grocery-name');
  const amountInput = document.getElementById('edit-grocery-amount');
  const unitSelect = document.getElementById('edit-grocery-unit');
  const aisleInput = document.getElementById('edit-grocery-aisle');
  
  if (!modal) return;
  
  editingGroceryItemName = itemName;
  
  // Find the item in grocery list
  const item = groceryList.find(i => i.name === itemName);
  if (!item) return;
  
  // Populate fields
  nameInput.value = item.name;
  
  // Get quantity from the new array format
  const quantities = itemQuantities[itemName];
  let amount = 1;
  let unit = '';
  
  if (Array.isArray(quantities) && quantities.length > 0) {
    // Use first quantity entry for the form
    // If there are multiple entries, show combined display as placeholder
    const firstQty = quantities[0];
    amount = firstQty.value || 1;
    unit = normalizeUnitName(firstQty.unit || '');
    
    // If multiple quantity entries exist, show the full quantity string as the amount
    // This allows users to see all quantities and edit them as a combined string
    if (quantities.length > 1) {
      const displayStr = formatQuantityDisplay(quantities);
      amountInput.value = displayStr;
      // Set unit to 'mixed' or the first unit
      unit = quantities[0].unit || '';
    } else {
      amountInput.value = amount;
    }
  } else {
    amountInput.value = amount;
  }
  
  // Normalize unit to match select options
  const unitMap = {
    'piece': '', 'pieces': '', 'pcs': '', 'pc': '',
    'grams': 'g', 'gram': 'g',
    'kilograms': 'kg', 'kilogram': 'kg',
    'milliliters': 'ml', 'milliliter': 'ml',
    'liters': 'L', 'liter': 'L', 'l': 'L',
    'cups': 'cup',
    'tablespoons': 'tbsp', 'tablespoon': 'tbsp',
    'teaspoons': 'tsp', 'teaspoon': 'tsp',
    'ounces': 'oz', 'ounce': 'oz',
    'pounds': 'lb', 'pound': 'lb',
    'bunches': 'bunch',
    'cans': 'can',
    'packs': 'pack', 'package': 'pack', 'packages': 'pack'
  };
  unit = unitMap[unit] !== undefined ? unitMap[unit] : unit;
  
  // Only set amountInput.value if not already set by multi-quantity handling
  if (!Array.isArray(quantities) || quantities.length <= 1) {
    amountInput.value = amount;
  }
  unitSelect.value = unit || '';
  
  // Get aisle and populate dropdown
  const currentAisle = itemAisles[itemName] || rememberedAisles[itemName.toLowerCase()] || '';
  
  // Build aisle dropdown options
  aisleInput.innerHTML = '<option value="">No aisle</option>';
  
  // Get all available aisles - category aisles first, then numbered aisles in order
  const categoryAisles = ['Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Bakery', 'Frozen', 'Pantry', 'Beverages', 'Snacks', 'Condiments & Sauces', 'Health & Beauty', 'Household'];
  const numberedAisles = ['Aisle 1', 'Aisle 2', 'Aisle 3', 'Aisle 4', 'Aisle 5', 'Aisle 6', 'Aisle 7', 'Aisle 8', 'Aisle 9', 'Aisle 10', 'Aisle 11', 'Aisle 12', 'Aisle 13', 'Aisle 14', 'Aisle 15'];
  const allAisles = [...categoryAisles, ...numberedAisles];
  
  allAisles.forEach(aisleName => {
    const option = document.createElement('option');
    option.value = aisleName;
    option.textContent = aisleName;
    if (aisleName === currentAisle) {
      option.selected = true;
    }
    aisleInput.appendChild(option);
  });
  
  // If current aisle is not in the list, add it
  if (currentAisle && !allAisles.includes(currentAisle)) {
    const option = document.createElement('option');
    option.value = currentAisle;
    option.textContent = currentAisle;
    option.selected = true;
    aisleInput.appendChild(option);
  }
  
  // Populate source info ("Generated from")
  const sourceValueEl = document.getElementById('edit-grocery-source-value');
  if (sourceValueEl) {
    const sources = itemSources[itemName];
    
    if (!sources || sources.length === 0) {
      // Manual item - no source meals
      sourceValueEl.textContent = 'Manual';
      sourceValueEl.className = 'edit-grocery-source-value';
      sourceValueEl.onclick = null;
    } else if (sources.length === 1) {
      const source = sources[0];
      sourceValueEl.textContent = source.name;
      sourceValueEl.className = 'edit-grocery-source-value tappable';
      const capturedItemName = itemName;
      sourceValueEl.onclick = () => {
        navigateToMealFromSource(source, capturedItemName);
      };
    } else {
      // Multiple source meals - show count and make tappable
      sourceValueEl.textContent = `${sources.length} meals`;
      sourceValueEl.className = 'edit-grocery-source-value tappable';
      sourceValueEl.onclick = () => {
        showSourceMealsModal(sources, itemName);
      };
    }
  }
  
  const priceInput = document.getElementById('edit-grocery-price');
  const priceUnitSelect = document.getElementById('edit-grocery-price-unit');
  if (priceInput && priceUnitSelect) {
    const normResult = normalizeIngredientName(itemName);
    const priceKey = normResult.groceryName || itemName.toLowerCase().trim();
    const perQtyInput = document.getElementById('edit-grocery-price-per-qty');
    const existingPrice = ingredientPrices[normalizeKey(priceKey)];
    if (existingPrice) {
      priceInput.value = parseFloat(existingPrice.price).toFixed(2);
      if (perQtyInput) perQtyInput.value = existingPrice.per_quantity || 1;
      priceUnitSelect.value = existingPrice.per_unit || 'kg';
      setPriceCombinedFromValues('edit-grocery-price-combined', existingPrice.per_quantity || 1, existingPrice.per_unit || 'kg');
    } else {
      priceInput.value = '';
      if (perQtyInput) perQtyInput.value = 1;
      priceUnitSelect.value = 'kg';
      setPriceCombinedFromValues('edit-grocery-price-combined', 1, 'kg');
    }
  }
  
  // Show modal
  modal.classList.add('active');

  const priceFieldGrocery = document.getElementById('edit-grocery-price');
  if (priceFieldGrocery) {
    const scrollHandlerG = () => {
      setTimeout(() => {
        priceFieldGrocery.closest('.price-input-group')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 300);
      priceFieldGrocery.removeEventListener('focus', scrollHandlerG);
    };
    priceFieldGrocery.addEventListener('focus', scrollHandlerG);
  }

  // Hide scroll-to-bottom button while editing
  const scrollBtn = document.getElementById('scroll-to-bottom-btn');
  if (scrollBtn) scrollBtn.style.display = 'none';
  
  // Hide hamburger menu while in edit mode
  const hamburgerBtn = document.querySelector('.settings-btn');
  if (hamburgerBtn) hamburgerBtn.style.display = 'none';
  
  // Add focus handlers to scroll inputs into view when keyboard opens (mobile)
  const inputs = modal.querySelectorAll('input, select');
  inputs.forEach(input => {
    input.addEventListener('focus', function() {
      setTimeout(() => {
        this.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 300);
    });
  });
}

function closeEditGroceryModal(event) {
  const modal = document.getElementById('edit-grocery-modal');
  if (modal) {
    modal.classList.remove('active');
  }
  editingGroceryItemName = null;
  
  // Re-show scroll-to-bottom button if needed
  updateScrollToBottomButton();
  
  // Re-show hamburger menu
  const hamburgerBtn = document.querySelector('.settings-btn');
  if (hamburgerBtn) hamburgerBtn.style.display = '';
}

function saveEditedGroceryItem() {
  const nameInput = document.getElementById('edit-grocery-name');
  const amountInput = document.getElementById('edit-grocery-amount');
  const unitSelect = document.getElementById('edit-grocery-unit');
  const aisleInput = document.getElementById('edit-grocery-aisle');
  
  const newName = nameInput.value.trim();
  const amountStr = amountInput.value.trim();
  const unit = unitSelect.value;
  const aisleValue = aisleInput.value.trim();
  
  if (!newName || !editingGroceryItemName) {
    closeEditGroceryModal();
    return;
  }
  
  // Find and update the item
  const itemIndex = groceryList.findIndex(i => i.name === editingGroceryItemName);
  if (itemIndex === -1) {
    closeEditGroceryModal();
    return;
  }
  
  const oldName = editingGroceryItemName;
  
  // Parse the amount - could be a number or a multi-quantity string like "1 piece, 50g"
  let newQuantities = [];
  
  // Check if this looks like a multi-quantity string (contains comma)
  if (amountStr.includes(',')) {
    // Parse comma-separated quantities like "1 piece, 50g"
    const parts = amountStr.split(',').map(p => p.trim());
    for (const part of parts) {
      const parsed = parseQuantityFromString(part);
      // For pantry items, skip fallback "1 piece" entries
      if (parsed.isFallback && isPantryNoPieceItem(newName)) {
        continue; // Skip this entry for pantry items
      }
      if (parsed.value > 0) {
        newQuantities.push({ value: parsed.value, unit: parsed.unit });
      }
    }
  }
  
  // If we didn't parse multiple quantities, use the simple format
  if (newQuantities.length === 0) {
    const amount = parseFloat(amountStr) || 0;
    // For pantry items with no explicit amount, use empty unit; otherwise use selected unit
    if (amount > 0) {
      newQuantities = [{ value: amount, unit: normalizeUnitName(unit) }];
    } else if (!isPantryNoPieceItem(newName)) {
      // Default to 1 piece only for non-pantry items
      newQuantities = [{ value: 1, unit: normalizeUnitName(unit) }];
    }
    // For pantry items with no amount, leave newQuantities empty
  }
  
  // Update grocery list item
  groceryList[itemIndex].name = newName;
  
  // Update quantities and sources
  if (oldName !== newName) {
    delete itemQuantities[oldName];
    delete checkedItems[oldName];
    delete itemAisles[oldName];
    // Transfer source info when renaming
    if (itemSources[oldName]) {
      itemSources[newName] = itemSources[oldName];
      delete itemSources[oldName];
    }
  }
  
  // Store quantities in the new array format
  itemQuantities[newName] = newQuantities;
  
  // Update aisle
  if (aisleValue) {
    itemAisles[newName] = aisleValue;
    rememberedAisles[newName.toLowerCase()] = aisleValue;
    localStorage.setItem('rememberedAisles', JSON.stringify(rememberedAisles));
  }
  
  const groceryPriceVal = parseFloat(document.getElementById('edit-grocery-price').value);
  const groceryPerQty = parseFloat(document.getElementById('edit-grocery-price-per-qty').value) || 1;
  const groceryPriceUnit = document.getElementById('edit-grocery-price-unit').value;
  if (!isNaN(groceryPriceVal) && groceryPriceVal > 0) {
    const normResult = normalizeIngredientName(newName);
    const priceKey = normResult.groceryName || newName.toLowerCase().trim();
    addIngredientPrice(priceKey, groceryPriceVal, groceryPerQty, groceryPriceUnit, 'user');
    
    const nPriceKey = normalizeKey(priceKey);
    const hasIng = (obj) => obj.ingredients && obj.ingredients.some(ing => {
      const ingKey = normalizeKey(ing.ingredient_key || (normalizeIngredientName(ing.name).groceryName || ing.name.toLowerCase().trim()));
      return ingKey === nPriceKey;
    });
    recipes.forEach(r => { if (hasIng(r)) updateMealCost(r); });
    saveRecipes();
    customMeals.forEach(meal => { if (hasIng(meal)) updateMealCost(meal); });
    localStorage.setItem('customMeals', JSON.stringify(customMeals));
  }
  
  // Save and render
  localStorage.setItem('checkedGroceryItems', JSON.stringify(checkedItems));
  saveData();
  renderGroceryList();
  closeEditGroceryModal();
  
  // Find and highlight the newly added/edited item after render
  setTimeout(() => {
    const groceryList = document.getElementById('grocery-list');
    if (groceryList) {
      const items = groceryList.querySelectorAll('.simple-grocery-item');
      // Search from the end (most recently added/edited)
      for (let i = items.length - 1; i >= 0; i--) {
        const nameSpan = items[i].querySelector('.grocery-item-name');
        if (nameSpan && nameSpan.textContent.toLowerCase() === newName.toLowerCase()) {
          // Highlight the simple-grocery-item div
          items[i].classList.add('item-added-highlight');
          // Scroll to the item (center it on screen)
          items[i].scrollIntoView({ behavior: 'smooth', block: 'center' });
          console.log('✨ Item highlighted and scrolled to:', newName);
          // Remove highlight after animation completes
          setTimeout(() => {
            items[i].classList.remove('item-added-highlight');
          }, 1500);
          break;
        }
      }
    }
  }, 350);
}

function deleteEditedGroceryItem() {
  if (!editingGroceryItemName) {
    closeEditGroceryModal();
    return;
  }
  
  // Remove from grocery list
  groceryList = groceryList.filter(i => i.name !== editingGroceryItemName);
  
  // Clean up related data
  delete itemQuantities[editingGroceryItemName];
  delete checkedItems[editingGroceryItemName];
  delete itemAisles[editingGroceryItemName];
  delete itemSources[editingGroceryItemName];
  
  localStorage.setItem('checkedGroceryItems', JSON.stringify(checkedItems));
  saveData();
  renderGroceryList();
  closeEditGroceryModal();
}

window.openEditGroceryModal = openEditGroceryModal;
window.closeEditGroceryModal = closeEditGroceryModal;
window.saveEditedGroceryItem = saveEditedGroceryItem;
window.deleteEditedGroceryItem = deleteEditedGroceryItem;

// ===== GROCERY SOURCE MEAL NAVIGATION =====
function navigateToMealFromSource(source, highlightIngredient) {
  const ingredientToHighlight = highlightIngredient || editingGroceryItemName || null;
  
  closeEditGroceryModal();
  
  if (source.isCustom) {
    const mealIndex = customMeals.findIndex(m => m.name === source.name);
    if (mealIndex >= 0) {
      openRecipeFromMeal(source.name, true, mealIndex, ingredientToHighlight);
    } else {
      showCustomAlert(`The meal "${source.name}" no longer exists.`, 'warning', 'Meal Not Found');
    }
  } else {
    if (typeof presetMeals === 'object' && presetMeals[source.name]) {
      openRecipeFromMeal(source.name, false, null, ingredientToHighlight);
    } else {
      showCustomAlert(`The meal "${source.name}" no longer exists.`, 'warning', 'Meal Not Found');
    }
  }
}

function showSourceMealsModal(sources, ingredientName) {
  const existingModal = document.getElementById('source-meals-modal');
  if (existingModal) {
    existingModal.remove();
  }
  
  const modal = document.createElement('div');
  modal.id = 'source-meals-modal';
  modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);z-index:10200;display:flex;align-items:center;justify-content:center;padding:20px;';
  modal.onclick = (e) => {
    if (e.target === modal) closeSourceMealsModal();
  };
  
  const popupDiv = document.createElement('div');
  popupDiv.className = 'edit-grocery-popup';
  popupDiv.onclick = (e) => e.stopPropagation();
  
  const headerDiv = document.createElement('div');
  headerDiv.className = 'edit-grocery-header';
  headerDiv.innerHTML = '<h3>Source Meals</h3>';
  const closeBtn = document.createElement('button');
  closeBtn.textContent = '✕';
  closeBtn.style.cssText = 'background:none !important;border:none !important;font-size:16px !important;color:#757575 !important;cursor:pointer;padding:4px;line-height:1;box-shadow:none !important;outline:none !important;';
  closeBtn.onclick = () => closeSourceMealsModal();
  headerDiv.appendChild(closeBtn);
  popupDiv.appendChild(headerDiv);
  
  const listDiv = document.createElement('div');
  listDiv.className = 'source-meals-list';
  
  sources.forEach(source => {
    const item = document.createElement('div');
    item.className = 'source-meal-item';
    item.innerHTML = `<span class="source-meal-name">${source.name}</span><span class="source-meal-arrow">›</span>`;
    item.onclick = () => {
      closeSourceMealsModal();
      navigateToMealFromSource(source, ingredientName);
    };
    listDiv.appendChild(item);
  });
  
  popupDiv.appendChild(listDiv);
  modal.appendChild(popupDiv);
  
  document.body.appendChild(modal);
}

function closeSourceMealsModal() {
  const modal = document.getElementById('source-meals-modal');
  if (modal) {
    modal.remove();
  }
}

window.navigateToMealFromSource = navigateToMealFromSource;
window.showSourceMealsModal = showSourceMealsModal;
window.closeSourceMealsModal = closeSourceMealsModal;

// ===== COOKING TIMER =====
let timerInterval = null;
let timerSeconds = 0;
let timerTotalSeconds = 0;
let timerRunning = false;
let timerPaused = false;
let timerWheelsInitialized = false;

function initTimerWheels() {
  if (timerWheelsInitialized) return;
  
  const hoursScroll = document.getElementById('hours-scroll');
  const minutesScroll = document.getElementById('minutes-scroll');
  const secondsScroll = document.getElementById('seconds-scroll');
  
  if (!hoursScroll || !minutesScroll || !secondsScroll) return;
  
  for (let i = 0; i <= 23; i++) {
    const item = document.createElement('div');
    item.className = 'timer-wheel-item';
    item.textContent = i;
    item.dataset.value = i;
    hoursScroll.appendChild(item);
  }
  
  for (let i = 0; i <= 59; i++) {
    const item = document.createElement('div');
    item.className = 'timer-wheel-item';
    item.textContent = i;
    item.dataset.value = i;
    minutesScroll.appendChild(item);
  }
  
  for (let i = 0; i <= 59; i++) {
    const item = document.createElement('div');
    item.className = 'timer-wheel-item';
    item.textContent = i;
    item.dataset.value = i;
    secondsScroll.appendChild(item);
  }
  
  [hoursScroll, minutesScroll, secondsScroll].forEach(scroll => {
    scroll.addEventListener('scroll', () => updateWheelSelection(scroll));
    scroll.addEventListener('scrollend', () => snapToNearestItem(scroll));
  });
  
  updateWheelSelection(hoursScroll);
  updateWheelSelection(minutesScroll);
  updateWheelSelection(secondsScroll);
  
  timerWheelsInitialized = true;
}

function updateWheelSelection(scrollElement) {
  const items = scrollElement.querySelectorAll('.timer-wheel-item');
  const scrollTop = scrollElement.scrollTop;
  const itemHeight = 50;
  const selectedIndex = Math.round(scrollTop / itemHeight);
  
  items.forEach((item, index) => {
    if (index === selectedIndex) {
      item.classList.add('selected');
    } else {
      item.classList.remove('selected');
    }
  });
}

function snapToNearestItem(scrollElement) {
  const itemHeight = 50;
  const scrollTop = scrollElement.scrollTop;
  const nearestIndex = Math.round(scrollTop / itemHeight);
  scrollElement.scrollTo({
    top: nearestIndex * itemHeight,
    behavior: 'smooth'
  });
}

function getWheelValue(scrollId) {
  const scroll = document.getElementById(scrollId);
  if (!scroll) return 0;
  const itemHeight = 50;
  const index = Math.round(scroll.scrollTop / itemHeight);
  return index;
}

function setWheelValue(scrollId, value) {
  const scroll = document.getElementById(scrollId);
  if (!scroll) return;
  const itemHeight = 50;
  scroll.scrollTop = value * itemHeight;
  updateWheelSelection(scroll);
}

function openTimerModal() {
  const modal = document.getElementById('timer-modal');
  if (modal) {
    modal.classList.add('active');
    initTimerWheels();
    updateTimerDisplay();
  }
}

function closeTimerModal() {
  const modal = document.getElementById('timer-modal');
  if (modal) {
    modal.classList.remove('active');
  }
}

function startTimerFromWheel() {
  const hours = getWheelValue('hours-scroll');
  const minutes = getWheelValue('minutes-scroll');
  const seconds = getWheelValue('seconds-scroll');
  
  timerTotalSeconds = (hours * 3600) + (minutes * 60) + seconds;
  timerSeconds = timerTotalSeconds;
  
  if (timerSeconds <= 0) {
    alert('Please set a time first');
    return;
  }
  
  document.getElementById('timer-hours').value = hours;
  document.getElementById('timer-minutes').value = minutes;
  document.getElementById('timer-seconds').value = seconds;
  
  timerRunning = true;
  timerPaused = false;
  
  showFloatingPill();
  closeTimerModal();
  
  timerInterval = setInterval(() => {
    if (timerSeconds > 0) {
      timerSeconds--;
      updateTimerDisplay();
      
      if (timerSeconds <= 10 && timerSeconds > 0) {
        const pill = document.getElementById('floating-timer-pill');
        if (pill) pill.classList.add('finishing');
      }
      
      if (timerSeconds === 0) {
        timerComplete();
      }
    }
  }, 1000);
}

function setTimerPreset(minutes) {
  timerTotalSeconds = minutes * 60;
  timerSeconds = timerTotalSeconds;
  
  document.getElementById('timer-minutes').value = minutes;
  document.getElementById('timer-seconds').value = 0;
  
  updateTimerDisplay();
}

function updateTimerFromCustomInput() {
  const minutes = parseInt(document.getElementById('timer-minutes').value) || 0;
  const seconds = parseInt(document.getElementById('timer-seconds').value) || 0;
  timerTotalSeconds = (minutes * 60) + seconds;
  timerSeconds = timerTotalSeconds;
  
  updateTimerDisplay();
}

function formatTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  
  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function updateTimerDisplay() {
  const display = document.getElementById('timer-display');
  const floatingTime = document.getElementById('floating-timer-time');
  const timeStr = formatTime(timerSeconds);
  
  if (display) display.textContent = timeStr;
  if (floatingTime) floatingTime.textContent = timeStr;
}

function updateTimerControls() {
  const startBtn = document.getElementById('timer-start-btn');
  const pauseBtn = document.getElementById('timer-pause-btn');
  const resumeBtn = document.getElementById('timer-resume-btn');
  const floatingPauseBtn = document.getElementById('floating-pause-btn');
  const floatingResumeBtn = document.getElementById('floating-resume-btn');
  
  if (timerRunning && !timerPaused) {
    if (startBtn) startBtn.style.display = 'none';
    if (pauseBtn) pauseBtn.style.display = 'inline-block';
    if (resumeBtn) resumeBtn.style.display = 'none';
    if (floatingPauseBtn) floatingPauseBtn.style.display = 'flex';
    if (floatingResumeBtn) floatingResumeBtn.style.display = 'none';
  } else if (timerRunning && timerPaused) {
    if (startBtn) startBtn.style.display = 'none';
    if (pauseBtn) pauseBtn.style.display = 'none';
    if (resumeBtn) resumeBtn.style.display = 'inline-block';
    if (floatingPauseBtn) floatingPauseBtn.style.display = 'none';
    if (floatingResumeBtn) floatingResumeBtn.style.display = 'flex';
  } else {
    if (startBtn) startBtn.style.display = 'inline-block';
    if (pauseBtn) pauseBtn.style.display = 'none';
    if (resumeBtn) resumeBtn.style.display = 'none';
    if (floatingPauseBtn) floatingPauseBtn.style.display = 'flex';
    if (floatingResumeBtn) floatingResumeBtn.style.display = 'none';
  }
}

function showFloatingPill() {
  const pill = document.getElementById('floating-timer-pill');
  if (pill) {
    pill.style.display = 'flex';
  }
}

function hideFloatingPill() {
  const pill = document.getElementById('floating-timer-pill');
  if (pill) {
    pill.style.display = 'none';
    pill.classList.remove('finishing');
  }
}

function startTimer() {
  const minutes = parseInt(document.getElementById('timer-minutes').value) || 0;
  const seconds = parseInt(document.getElementById('timer-seconds').value) || 0;
  
  if (timerTotalSeconds === 0) {
    timerTotalSeconds = (minutes * 60) + seconds;
    timerSeconds = timerTotalSeconds;
  }
  
  if (timerSeconds <= 0) {
    alert('Please set a time first');
    return;
  }
  
  timerRunning = true;
  timerPaused = false;
  
  updateTimerControls();
  showFloatingPill();
  closeTimerModal();
  
  timerInterval = setInterval(() => {
    if (timerSeconds > 0) {
      timerSeconds--;
      updateTimerDisplay();
      
      if (timerSeconds <= 10 && timerSeconds > 0) {
        const pill = document.getElementById('floating-timer-pill');
        if (pill) pill.classList.add('finishing');
      }
      
      if (timerSeconds === 0) {
        timerComplete();
      }
    }
  }, 1000);
}

function pauseTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  timerPaused = true;
  updateTimerControls();
}

function resumeTimer() {
  if (!timerRunning) return;
  
  timerPaused = false;
  updateTimerControls();
  
  timerInterval = setInterval(() => {
    if (timerSeconds > 0) {
      timerSeconds--;
      updateTimerDisplay();
      
      if (timerSeconds <= 10 && timerSeconds > 0) {
        const pill = document.getElementById('floating-timer-pill');
        if (pill) pill.classList.add('finishing');
      }
      
      if (timerSeconds === 0) {
        timerComplete();
      }
    }
  }, 1000);
}

function resetTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  
  timerRunning = false;
  timerPaused = false;
  timerSeconds = 0;
  timerTotalSeconds = 0;
  
  document.getElementById('timer-minutes').value = 0;
  document.getElementById('timer-seconds').value = 0;
  document.querySelectorAll('.timer-preset-btn').forEach(btn => btn.classList.remove('active'));
  
  updateTimerDisplay();
  updateTimerControls();
  hideFloatingPill();
}

function timerComplete() {
  console.log('Timer complete called!');
  
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  
  timerRunning = false;
  timerPaused = false;
  
  const pill = document.getElementById('floating-timer-pill');
  if (pill) {
    pill.classList.add('finishing');
    console.log('Added finishing class to pill');
  }
  
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate([200, 100, 200, 100, 200]);
      console.log('Vibration triggered');
    } else {
      console.log('Vibration API not available');
    }
  } catch (e) {
    console.log('Vibration failed:', e);
  }
  
  playTimerChime();
  
  showTimerCompletePopup();
}

function showTimerCompletePopup() {
  let popup = document.getElementById('timer-complete-popup');
  if (!popup) {
    popup = document.createElement('div');
    popup.id = 'timer-complete-popup';
    popup.innerHTML = `
      <div class="timer-popup-content">
        <div class="timer-popup-icon">✓</div>
        <div class="timer-popup-title">Timer Complete!</div>
        <div class="timer-popup-subtitle">Your timer has finished</div>
        <div class="timer-popup-buttons">
          <button class="timer-popup-btn" onclick="dismissTimerPopup()">Done</button>
          <button class="timer-popup-btn secondary" onclick="dismissAndResetTimer()">Reset</button>
        </div>
      </div>
    `;
    document.body.appendChild(popup);
  }
  popup.classList.add('show');
}

function hideTimerCompletePopup() {
  const popup = document.getElementById('timer-complete-popup');
  if (popup) {
    popup.classList.remove('show');
  }
}

function dismissTimerPopup() {
  stopTimerChime();
  hideTimerCompletePopup();
  resetTimer();
}

function dismissAndResetTimer() {
  stopTimerChime();
  hideTimerCompletePopup();
  const savedTotal = timerTotalSeconds;
  resetTimer();
  if (savedTotal > 0) {
    timerTotalSeconds = savedTotal;
    timerSeconds = savedTotal;
    const hours = Math.floor(savedTotal / 3600);
    const mins = Math.floor((savedTotal % 3600) / 60);
    const secs = savedTotal % 60;
    document.getElementById('timer-hours').value = hours;
    document.getElementById('timer-minutes').value = mins;
    document.getElementById('timer-seconds').value = secs;
    
    timerRunning = true;
    timerPaused = false;
    showFloatingPill();
    
    timerInterval = setInterval(() => {
      if (timerSeconds > 0) {
        timerSeconds--;
        updateTimerDisplay();
        
        if (timerSeconds <= 10 && timerSeconds > 0) {
          const pill = document.getElementById('floating-timer-pill');
          if (pill) pill.classList.add('finishing');
        }
        
        if (timerSeconds === 0) {
          timerComplete();
        }
      }
    }, 1000);
  }
}

let chimeAudioContext = null;
let chimeInterval = null;

function playTimerChime() {
  console.log('Playing timer chime...');
  stopTimerChime();
  
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      console.log('AudioContext not available');
      return;
    }
    
    chimeAudioContext = new AudioContextClass();
    
    if (chimeAudioContext.state === 'suspended') {
      chimeAudioContext.resume();
    }
    
    function playChimeOnce() {
      if (!chimeAudioContext || chimeAudioContext.state === 'closed') return;
      
      const now = chimeAudioContext.currentTime;
      const frequencies = [523.25, 659.25, 783.99];
      
      frequencies.forEach((freq, index) => {
        const oscillator = chimeAudioContext.createOscillator();
        const gainNode = chimeAudioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(chimeAudioContext.destination);
        
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(freq, now);
        
        const startTime = now + (index * 0.12);
        const peakTime = startTime + 0.02;
        const endTime = startTime + 0.4;
        
        gainNode.gain.setValueAtTime(0, startTime);
        gainNode.gain.linearRampToValueAtTime(0.15, peakTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, endTime);
        
        oscillator.start(startTime);
        oscillator.stop(endTime);
      });
    }
    
    playChimeOnce();
    chimeInterval = setInterval(playChimeOnce, 1500);
    
    console.log('Chime sound initiated (looping)');
    
  } catch (e) {
    console.log('Chime error:', e);
  }
}

function stopTimerChime() {
  if (chimeInterval) {
    clearInterval(chimeInterval);
    chimeInterval = null;
  }
  if (chimeAudioContext) {
    chimeAudioContext.close().catch(() => {});
    chimeAudioContext = null;
  }
}

document.getElementById('timer-minutes')?.addEventListener('input', updateTimerFromCustomInput);
document.getElementById('timer-seconds')?.addEventListener('input', updateTimerFromCustomInput);

// ===== FIX BOTTOM NAV DURING iOS OVERSCROLL =====
// Uses visualViewport API to counteract the viewport displacement during rubber-band bounce
(function initBottomNavOverscrollFix() {
  const bottomNav = document.getElementById('bottom-nav');
  if (!bottomNav) return;
  
  if (window.visualViewport) {
    const updateNavPosition = () => {
      const offsetTop = window.visualViewport.offsetTop;
      if (offsetTop !== 0) {
        bottomNav.style.transform = `translate3d(0, ${-offsetTop}px, 0)`;
      } else {
        bottomNav.style.transform = 'translate3d(0, 0, 0)';
      }
    };
    
    window.visualViewport.addEventListener('scroll', updateNavPosition, { passive: true });
    window.visualViewport.addEventListener('resize', updateNavPosition, { passive: true });
  }
})();

