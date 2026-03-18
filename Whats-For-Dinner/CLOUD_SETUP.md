
# Cloud Storage Setup Instructions

Your meal planner app now supports cloud storage! Follow these steps to set it up:

## Option 1: Supabase (Recommended - Free & Easy)

### Step 1: Create Supabase Account
1. Go to [supabase.com](https://supabase.com)
2. Sign up for a free account
3. Create a new project

### Step 2: Create Database Tables
In your Supabase project dashboard:

1. Go to **SQL Editor**
2. Run this SQL to create the necessary tables:

```sql
-- Drop existing tables if they exist
DROP TABLE IF EXISTS custom_meals CASCADE;
DROP TABLE IF EXISTS grocery_lists CASCADE;

-- Create meals table for storing all meal names
CREATE TABLE meals (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  is_custom BOOLEAN DEFAULT false,
  ingredients TEXT[] DEFAULT '{}',
  steps TEXT[] DEFAULT '{}',
  cook_time TEXT DEFAULT 'Not specified',
  dietary_filters TEXT[] DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create groceries table for storing grocery items
CREATE TABLE groceries (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  checked BOOLEAN DEFAULT false,
  quantity INTEGER DEFAULT 1,
  price DECIMAL(10,2),
  aisle TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create meal_plans table for storing generated meal plans
CREATE TABLE meal_plans (
  id BIGSERIAL PRIMARY KEY,
  meals JSONB NOT NULL DEFAULT '[]',
  title TEXT DEFAULT 'Meal Plan',
  plan_type TEXT DEFAULT 'week',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create settings table for app preferences
CREATE TABLE app_settings (
  id BIGSERIAL PRIMARY KEY,
  color_theme TEXT DEFAULT 'pink',
  custom_aisles TEXT[] DEFAULT ARRAY['Produce', 'Dairy', 'Meat & Seafood', 'Bakery', 'Frozen Foods', 'Pantry', 'Snacks', 'Beverages', 'Health & Beauty', 'Household'],
  remembered_prices JSONB DEFAULT '{}',
  remembered_aisles JSONB DEFAULT '{}',
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Insert default settings
INSERT INTO app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Enable Row Level Security (RLS)
ALTER TABLE meals ENABLE ROW LEVEL SECURITY;
ALTER TABLE groceries ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

-- Create policies to allow all operations (since no auth is required yet)
CREATE POLICY "Allow all operations on meals" ON meals FOR ALL USING (true);
CREATE POLICY "Allow all operations on groceries" ON groceries FOR ALL USING (true);
CREATE POLICY "Allow all operations on meal_plans" ON meal_plans FOR ALL USING (true);
CREATE POLICY "Allow all operations on app_settings" ON app_settings FOR ALL USING (true);

-- Create indexes for better performance
CREATE INDEX idx_meals_name ON meals(name);
CREATE INDEX idx_groceries_name ON groceries(name);
CREATE INDEX idx_groceries_checked ON groceries(checked);
CREATE INDEX idx_meal_plans_updated ON meal_plans(updated_at);

-- Insert some default meals to get started
INSERT INTO meals (name, is_custom, ingredients) VALUES
('One-Pan Chicken & Veggies', false, ARRAY['chicken breast', 'mixed vegetables', 'olive oil', 'herbs', 'garlic']),
('Beef Tacos', false, ARRAY['ground beef', 'taco shells', 'cheese', 'lettuce', 'salsa']),
('Pasta Aglio e Olio', false, ARRAY['spaghetti', 'garlic', 'olive oil', 'red pepper flakes', 'parsley']),
('Fried Rice', false, ARRAY['rice', 'eggs', 'mixed vegetables', 'soy sauce', 'garlic']),
('Stir Fry Noodles', false, ARRAY['noodles', 'mixed vegetables', 'soy sauce', 'sesame oil', 'ginger']),
('Salmon & Sweet Potato', false, ARRAY['salmon fillet', 'sweet potatoes', 'olive oil', 'lemon', 'herbs']),
('Homemade Burgers', false, ARRAY['ground beef', 'burger buns', 'cheese', 'lettuce', 'tomato']),
('Creamy Pesto Pasta', false, ARRAY['pasta', 'pesto sauce', 'cream', 'parmesan', 'pine nuts']),
('Chicken Caesar Wraps', false, ARRAY['chicken breast', 'tortillas', 'romaine lettuce', 'caesar dressing', 'parmesan']),
('Loaded Baked Potatoes', false, ARRAY['potatoes', 'cheese', 'bacon', 'sour cream', 'chives'])
ON CONFLICT (name) DO NOTHING;
```

### Step 3: Get Your Project Details
1. Go to **Settings** → **API**
2. Copy your **Project URL** and **anon/public key**

### Step 4: Update Configuration
Your configuration is already set up in `supabase-config.js`. The app will automatically use the new table structure.

### Step 5: Test It!
1. Add a custom meal in your app
2. Add items to your grocery list
3. Refresh the page - everything should persist!
4. Open the app on another device/browser - your data should sync!

## Database Schema Overview

- **meals**: Stores all meal names (both preset and custom)
- **groceries**: Stores grocery items with checked status, quantities, prices, and aisles
- **meal_plans**: Stores generated meal plans
- **app_settings**: Stores app preferences like theme and remembered prices/aisles

## Fallback Mode
If you don't set up cloud storage, the app will automatically fall back to localStorage (device-only storage) so everything still works normally.

## Future: User Authentication
Later, you can add user authentication by:
1. Enabling Supabase Auth
2. Adding login/signup forms
3. Updating the RLS policies to filter by user_id

## Troubleshooting
- Check browser console for any error messages
- Verify your Supabase URL and key are correct
- Make sure the database tables were created successfully
- Test the SQL queries in Supabase SQL Editor first

Your app now supports:
✅ Cloud storage for meals and grocery lists
✅ Cross-device synchronization
✅ Persistent data across page reloads
✅ Shared data via URL access
✅ Individual item management
