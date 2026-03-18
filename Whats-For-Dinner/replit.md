# DinnerDash - Meal Planner App

## Overview
DinnerDash is a meal planner application designed to simplify meal preparation by helping users discover, plan, and manage dinner recipes. It offers features like recipe generation, custom meal planning, grocery list creation, AI-powered recipe extraction from photos and text, and aims to provide an intuitive experience for home cooks using modern web technologies and AI. The project's vision is to streamline culinary organization and enhance usability.

## User Preferences
I prefer iterative development, so please break down tasks into smaller, manageable steps. Before making major changes, especially to core architectural components or introducing new libraries, please ask for confirmation. For any UI/UX suggestions, provide mockups or detailed descriptions. I appreciate clear and concise explanations for technical decisions.

## System Architecture
The application features a client-side heavy architecture with a frontend built using vanilla HTML, CSS, and JavaScript. A Flask backend, running on Python, handles AI integrations and secure API calls to the OpenAI GPT-4o vision model.

**UI/UX Decisions:**
- **Color Scheme:** Charcoal, orange, and white palette (`#F7941D` primary, `#2D2D2D` text, `#F8F8F8` backgrounds) with a flat design aesthetic.
- **Navigation:** Fixed bottom navigation bar with "Meals," "Planner," and "Groceries" tabs; "Meals" is the default view.
- **Layout:** Full-width content, centered semi-bold section headers with subtle dividers.
- **Interactivity:** Smooth animations and minimal button styling with hover effects.
- **Button Hierarchy:** Distinct styles for primary (solid orange) and secondary (warm off-white gradient with orange outline) actions.

**Technical Implementations & Feature Specifications:**
- **Onboarding:** Welcome overlay for first-time users; direct access to Meals for returning users.
- **Meal Creation:** A Floating Action Button (FAB) provides options to "Scan Recipe" (photo), "Paste Recipe" (text), "Paste Link" (URL), or "Add Manually."
- **Meal Management:** Users can add, edit, delete, and favorite meals.
- **Meal Generation:** Supports single random meal generation, 7-day meal plan generation, and custom weekly planning.
- **Smart Planner:** Intelligently orders 7-day meal plans to reduce food waste based on ingredient perishability.
- **Grocery List:** Automatically generated from planned meals or manually created, featuring quick-add buttons, voice input, and an Aisle Memory System.
- **Pantry Item Exclusion:** Excludes common pantry staples from auto-generated grocery lists with an option to review excluded items.
- **Personalized Quick Add Memory:** Dynamically personalizes quick-add buttons based on user item frequency and recency.
- **Grocery Quantity Conflict Handling:** Merges items with the same normalized name, summing quantities for compatible units, and preserving distinct entries for different units.
- **Ingredient Normalization:** Uses a generic, configuration-driven pipeline to standardize ingredient names for grocery lists, extracting quantities/units, applying derived-form patterns, stripping instructional phrases, performing spelling normalization, removing generic descriptors, collapsing subtype families, and handling plural/singular forms.
- **Grocery Quantity Display:** All grocery list items prominently display formatted quantities with units (e.g., "200g", "1 cup") or count for unitless items.
- **AI Integration:** Utilizes the GPT-4o vision model via Flask for extracting recipe details from photos and parsing pasted text into structured JSON.
- **Unified Add Meal Flow:** Both photo scan and text paste functionalities funnel into the same pre-filled "Add Manually" form for consistent user experience.
- **Data Persistence:** Primarily uses browser `localStorage`; Supabase offers optional cloud synchronization.
- **Recipe Details:** Dedicated page with adjustable servings, tabbed sections (ingredients, instructions, notes, nutrition), and save/favorite toggles.
- **Ingredient Scaling System:** Ingredient quantities scale proportionally with servings based on a `baseQuantity` per serving, preventing compounding errors. Cost calculations always use `baseQuantity` (per-1-serving amounts) so `totalMealCost` and `costPerServing` remain stable regardless of the servings slider position.
- **Timer Feature:** Integrated cooking timer with presets, custom input, floating display, and audio/visual feedback.
- **Nutrition Feature:** Calculates estimated calories per serving using an internal calorie database, accounting for cooked/uncooked states, high-fat staples, densities, and unit conversions. Includes a "Per serving" vs. "Whole recipe" toggle.
- **Cooked-by-Default Nutrition:** Ambiguous grain/legume ingredients default to cooked nutrition values unless "dry," "uncooked," "dried," or "raw" keywords are present.
- **Identity-Preserving Normalization:** Modifiers changing ingredient identity (e.g., "dried," "cooked," "raw," "juice," "zest," "water") are not stripped during normalization. Compound modifier matching routes to specific nutritional data (e.g., "pasta water" → 0 cal).
- **Ingredient Deduplication/Merging:** Before nutrition calculations, ingredient names are normalized and merged based on canonical keys, summing quantities for identical ingredients.
- **Ingredient Prices Data Store:** `localStorage`-backed store for user-defined ingredient prices, normalized to base units (kg/L/each). Supports adding, updating, and retrieving prices, with a bundled `ingredient_price_defaults.json` for fallback prices.
- **Cost Exclusion List:** Excludes negligible-cost items (e.g., salt, spices, water) from meal costing based on exact matches and regex patterns.
- **Ingredient Cost Calculation with Fallback:** Computes ingredient costs using a cascade: direct unit conversion, estimation via piece weight or package keywords, category-based fallback, or marked as unpriced.
- **Inline Price Editing:** Allows users to edit ingredient prices directly within the ingredient editor on recipe detail pages and grocery list editors, saving them as user overrides in `localStorage`. Price editing is not available during meal creation (scan, paste, manual add) — only after a recipe is saved.
- **Meal Cost Calculation:** Silently prices ingredients that can be priced and skips unpriced ones without any modal or warning. No "Fix Missing Prices" modal — users edit prices via the ingredient editor on the recipe detail page.
- **Single Source of Truth for Cost:** Two canonical fields on each meal/recipe object: `totalMealCost` (sum of ingredient costs) and `costPerServing` (totalMealCost ÷ servings). Computed by `updateMealCost()` whenever ingredients, quantities, servings, or prices change. All UI components (meal cards, recipe detail, ingredient editor) read these stored values — no independent recalculation. `recomputeAllMealCosts()` runs on startup after price defaults load to ensure freshness. Recipe is the authoritative data source; customMeals are synced from recipes via `syncCustomMealsFromRecipes()`.
- **Meal Cost Display:** Meal cards show estimated cost per serving with "/srv" label. Recipe detail ingredients tab shows inline per-serving cost next to each ingredient and an "Est. per serving" total row. Ingredient editor also shows "Est. per serving" cost. Meals can be sorted by "Cheapest per serving."
- **Recently Used Meals:** Tracks and displays most recently accessed meals as the default sort filter.
- **Meal Card Context Menu:** Long-press/right-click provides options to Add to Planner, Rename, and Delete meals.
- **Accessibility:** Semantic HTML, ARIA labels, and keyboard navigation are integrated.

## External Dependencies
- **Flask (Python):** Backend for AI integration.
- **OpenAI GPT-4o Vision Model:** Powers AI recipe extraction.
- **OpenAI Whisper API:** Fallback for speech-to-text transcription.
- **Web Speech API:** Primary speech-to-text for compatible browsers.
- **Supabase (Optional):** Cloud storage for cross-device data synchronization.