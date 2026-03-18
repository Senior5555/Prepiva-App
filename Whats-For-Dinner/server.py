import os
import base64
import json
import re
import requests
from flask import Flask, request, jsonify, send_from_directory, make_response
from openai import OpenAI
from tenacity import retry, stop_after_attempt, wait_exponential, retry_if_exception

app = Flask(__name__, static_folder='.', static_url_path='')
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0

# USDA FoodData Central API
USDA_API_KEY = os.environ.get("USDA_API_KEY")
USDA_API_URL = "https://api.nal.usda.gov/fdc/v1/foods/search"

# In-memory cache for USDA nutrition lookups
nutrition_cache = {}

@app.after_request
def add_header(response):
    # Disable caching for all responses during development
    response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
    response.headers['Pragma'] = 'no-cache'
    response.headers['Expires'] = '0'
    return response

AI_INTEGRATIONS_OPENAI_API_KEY = os.environ.get("AI_INTEGRATIONS_OPENAI_API_KEY")
AI_INTEGRATIONS_OPENAI_BASE_URL = os.environ.get("AI_INTEGRATIONS_OPENAI_BASE_URL")

# the newest OpenAI model is "gpt-5" which was released August 7, 2025.
# do not change this unless explicitly requested by the user
openai_client = OpenAI(
    api_key=AI_INTEGRATIONS_OPENAI_API_KEY,
    base_url=AI_INTEGRATIONS_OPENAI_BASE_URL
)


def is_rate_limit_error(exception):
    error_msg = str(exception)
    return (
        "429" in error_msg
        or "RATELIMIT_EXCEEDED" in error_msg
        or "quota" in error_msg.lower()
        or "rate limit" in error_msg.lower()
        or (hasattr(exception, "status_code") and exception.status_code == 429)
    )


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=2, max=30),
    retry=retry_if_exception(is_rate_limit_error),
    reraise=True
)
def extract_recipe_from_images(images_base64):
    """Extract recipe from one or more images. images_base64 can be a string or list of strings."""
    if isinstance(images_base64, str):
        images_base64 = [images_base64]
    
    prompt = """You are a VERBATIM text extraction tool. Extract EXACTLY what is printed. Do NOT add, infer, estimate, convert, or modify ANY data.

Return a JSON object:
{
    "title": "Recipe name exactly as printed",
    "cookingTime": number (in minutes, null if not explicitly stated),
    "servings": number (exactly as stated, 0 if not stated),
    "ingredients": [
        {"name": "ingredient name ONLY - no quantity, no unit", "quantity": number or 0, "unit": "unit or empty string", "section": "section heading"}
    ],
    "instructions": ["Step 1 exactly as written...", "Step 2...", ...],
    "notes": ["Each note as separate element"]
}

RULES:

1. SPLIT each ingredient line into THREE separate fields:
   - "name": the ingredient name ONLY (no numbers, no units, no labels)
   - "quantity": just the number (0 if none written)
   - "unit": just the unit abbreviation (empty string "" if none written)

   CORRECT examples:
   "jasmine rice"         → name:"jasmine rice",     quantity:0,    unit:""
   "1 carrot"             → name:"carrot",            quantity:1,    unit:""
   "1 zucchini"           → name:"zucchini",          quantity:1,    unit:""
   "1 garlic clove"       → name:"garlic clove",      quantity:1,    unit:""
   "1 spring onion"       → name:"spring onion",      quantity:1,    unit:""
   "1 long red chilli"    → name:"long red chilli",   quantity:1,    unit:""
   "oyster sauce"         → name:"oyster sauce",      quantity:0,    unit:""
   "40g kecap manis"      → name:"kecap manis",       quantity:40,   unit:"g"
   "beef stir-fry"        → name:"beef stir-fry",     quantity:0,    unit:""
   "cornflour"            → name:"cornflour",         quantity:0,    unit:""
   "roasted cashews"      → name:"roasted cashews",   quantity:0,    unit:""
   "50g baby spinach leaves" → name:"baby spinach leaves", quantity:50, unit:"g"
   "sesame oil"           → name:"sesame oil",        quantity:0,    unit:""
   "1 tbs soy sauce"      → name:"soy sauce",         quantity:1,    unit:"tbs"
   "1 tsp sugar"          → name:"sugar",              quantity:1,    unit:"tsp"
   "1½ tbs neutral-flavoured oil" → name:"neutral-flavoured oil", quantity:1.5, unit:"tbs"

   WRONG examples (NEVER do this):
   name:"40g kecap manis"           ← WRONG: quantity+unit leaked into name
   name:"1 carrot"                  ← WRONG: quantity leaked into name
   name:"250g beef stir-fry strips" ← WRONG: quantity+unit leaked into name
   name:"oil" (for "sesame oil")    ← WRONG: name was shortened
   name:"medium carrot"             ← WRONG: "medium" was invented

2. IGNORE these markings - strip them from output:
   - Superscript allergen numbers: 1,2,3,4,5,6,7,8 etc.
   - Size labels like (M), (S), (L) at the start of ingredient lines
   - Asterisk footnotes

3. PRESERVE full ingredient names exactly as printed:
   - "sesame oil" stays "sesame oil" (NOT "oil")
   - "beef stir-fry" stays "beef stir-fry" (NOT "beef" or "beef stir-fry strips")
   - "neutral-flavoured oil" stays "neutral-flavoured oil" (NOT "oil")
   - "baby spinach leaves" stays "baby spinach leaves" (NOT "spinach")
   - NEVER shorten, simplify, or generalize names

4. QUANTITIES - only what is printed:
   - No quantity written → quantity: 0
   - Preserve original unit abbreviations (tbs, tsp, g, ml)
   - NEVER convert units
   - NEVER invent quantities
   - "1½" → 1.5, "½" → 0.5

5. SECTIONS - preserve ingredient grouping:
   - Add "section" field with the exact section heading text
   - e.g. "What we send", "What you'll require", "From your pantry"
   - Keep ingredients in their original section

6. ONLY extract from ingredient lists:
   - Do NOT pull ingredients or quantities from cooking instructions
   - Do NOT add "water" unless it appears in an ingredient list
   - Do NOT extract from "Utensils", "Allergens", or "Nutrition" sections

7. INSTRUCTIONS: Copy each step exactly as written.
8. COOKING TIME: Only extract if explicitly stated (e.g. "Cook time: 25 mins"). If no cooking time is written anywhere in the image, use null. NEVER default to 30 or any other number.
9. MULTIPLE IMAGES: Combine from all images of the same recipe.
10. NOTES: Each note/tip as a separate array element.

You are a photocopier. Output ONLY what is printed. Add NOTHING. Shorten NOTHING. Invent NOTHING.

Return ONLY valid JSON, no other text."""

    content = [{"type": "text", "text": prompt}]
    for img_base64 in images_base64:
        content.append({
            "type": "image_url",
            "image_url": {
                "url": f"data:image/jpeg;base64,{img_base64}",
                "detail": "high"  # Use high detail for better text extraction
            }
        })

    print(f"📸 Extracting recipe from {len(images_base64)} image(s)...")
    
    response = openai_client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {
                "role": "user",
                "content": content
            }
        ],
        max_tokens=4096,
        temperature=0,  # Deterministic output for consistent extraction
        response_format={"type": "json_object"}
    )
    
    result = response.choices[0].message.content
    print(f"📝 AI Response: {result[:500]}...")  # Log first 500 chars for debugging
    
    return result


@app.route('/')
def serve_index():
    return send_from_directory('.', 'index.html')


@app.route('/<path:path>')
def serve_static(path):
    return send_from_directory('.', path)


@app.route('/api/extract-recipe', methods=['POST'])
def extract_recipe():
    try:
        data = request.get_json()
        
        images_base64 = []
        
        if data and 'images' in data and isinstance(data['images'], list):
            for image_data in data['images']:
                if image_data.startswith('data:'):
                    images_base64.append(image_data.split(',')[1])
                else:
                    images_base64.append(image_data)
        elif data and 'image' in data:
            image_data = data['image']
            if image_data.startswith('data:'):
                images_base64.append(image_data.split(',')[1])
            else:
                images_base64.append(image_data)
        else:
            return jsonify({'error': 'No image provided'}), 400
        
        if not images_base64:
            return jsonify({'error': 'No valid images provided'}), 400
        
        result = extract_recipe_from_images(images_base64)
        if not result:
            return jsonify({'error': 'No response from AI'}), 500
        recipe_data = json.loads(result)
        
        if 'ingredients' not in recipe_data:
            recipe_data['ingredients'] = []
        
        unit_abbreviations = {
            'tablespoon': 'tbsp', 'tablespoons': 'tbsp',
            'teaspoon': 'tsp', 'teaspoons': 'tsp',
            'gram': 'g', 'grams': 'g',
            'kilogram': 'kg', 'kilograms': 'kg',
            'milliliter': 'ml', 'milliliters': 'ml', 'millilitres': 'ml',
            'liter': 'L', 'liters': 'L', 'litre': 'L', 'litres': 'L',
            'ounce': 'oz', 'ounces': 'oz',
            'pound': 'lb', 'pounds': 'lb',
            'cup': 'cup', 'cups': 'cups',
            'packet': 'pack', 'packets': 'pack', 'package': 'pack', 'packages': 'pack',
        }
        for ing in recipe_data.get('ingredients', []):
            unit = ing.get('unit', '')
            if unit.lower() in unit_abbreviations:
                ing['unit'] = unit_abbreviations[unit.lower()]
        
        if 'instructions' not in recipe_data:
            recipe_data['instructions'] = []
        if 'title' not in recipe_data:
            recipe_data['title'] = 'Untitled Recipe'
        if 'cookingTime' not in recipe_data:
            recipe_data['cookingTime'] = None
        if 'servings' not in recipe_data:
            recipe_data['servings'] = 2
        if 'notes' not in recipe_data:
            recipe_data['notes'] = []
        elif isinstance(recipe_data['notes'], str):
            notes_str = recipe_data['notes'].strip()
            if notes_str:
                # Split by common separators: numbered lists, bullet points, or sentences ending with period followed by capital
                import re as re_notes
                # First try splitting by bullet points or numbered items
                if re_notes.search(r'(?:^|\n)\s*(?:\d+[.):]|\-|\•|\*)', notes_str):
                    notes_list = re_notes.split(r'\s*(?:\n\s*)?(?:\d+[.):]|\-|\•|\*)\s*', notes_str)
                else:
                    # Split by sentences (period/exclamation/question followed by space and capital letter)
                    notes_list = re_notes.split(r'(?<=[.!?])\s+(?=[A-Z])', notes_str)
                recipe_data['notes'] = [n.strip() for n in notes_list if n.strip()]
            else:
                recipe_data['notes'] = []
        
        return jsonify({'success': True, 'recipe': recipe_data})
        
    except json.JSONDecodeError as e:
        return jsonify({'error': f'Failed to parse recipe data: {str(e)}'}), 500
    except Exception as e:
        return jsonify({'error': f'Failed to extract recipe: {str(e)}'}), 500


@app.route('/api/parse-recipe-text', methods=['POST'])
def parse_recipe_text():
    try:
        data = request.get_json()
        recipe_text = data.get('text', '').strip() if data else ''
        
        if not recipe_text:
            return jsonify({'error': 'No recipe text provided'}), 400
        
        if len(recipe_text) < 10:
            return jsonify({'error': 'Text is too short to extract a recipe from'}), 400
        
        result = extract_recipe_from_text(recipe_text)
        if not result:
            return jsonify({'error': 'No response from AI'}), 500
        
        recipe_data = json.loads(result)
        
        if 'ingredients' not in recipe_data:
            recipe_data['ingredients'] = []
        
        unit_abbreviations = {
            'tablespoon': 'tbsp', 'tablespoons': 'tbsp',
            'teaspoon': 'tsp', 'teaspoons': 'tsp',
            'gram': 'g', 'grams': 'g',
            'kilogram': 'kg', 'kilograms': 'kg',
            'milliliter': 'ml', 'milliliters': 'ml', 'millilitres': 'ml',
            'liter': 'L', 'liters': 'L', 'litre': 'L', 'litres': 'L',
            'ounce': 'oz', 'ounces': 'oz',
            'pound': 'lb', 'pounds': 'lb',
            'cup': 'cup', 'cups': 'cups',
            'packet': 'pack', 'packets': 'pack', 'package': 'pack', 'packages': 'pack',
        }
        for ing in recipe_data.get('ingredients', []):
            unit = ing.get('unit', '')
            if unit.lower() in unit_abbreviations:
                ing['unit'] = unit_abbreviations[unit.lower()]
        
        if 'instructions' not in recipe_data:
            recipe_data['instructions'] = []
        if 'title' not in recipe_data or not recipe_data['title']:
            recipe_data['title'] = 'Untitled Recipe'
        if 'cookingTime' not in recipe_data:
            recipe_data['cookingTime'] = None
        if not recipe_data.get('servings'):
            recipe_data['servings'] = 2
        if 'notes' not in recipe_data:
            recipe_data['notes'] = []
        elif isinstance(recipe_data['notes'], str):
            notes_str = recipe_data['notes'].strip()
            if notes_str:
                import re as re_notes
                if re_notes.search(r'(?:^|\n)\s*(?:\d+[.):]|\-|\•|\*)', notes_str):
                    notes_list = re_notes.split(r'\s*(?:\n\s*)?(?:\d+[.):]|\-|\•|\*)\s*', notes_str)
                else:
                    notes_list = re_notes.split(r'(?<=[.!?])\s+(?=[A-Z])', notes_str)
                recipe_data['notes'] = [n.strip() for n in notes_list if n.strip()]
            else:
                recipe_data['notes'] = []
        
        for ing in recipe_data.get('ingredients', []):
            if 'name' not in ing or not ing['name']:
                ing['name'] = 'unknown ingredient'
            if 'quantity' not in ing:
                ing['quantity'] = 0
            if 'unit' not in ing:
                ing['unit'] = ''
        
        return jsonify({'success': True, 'recipe': recipe_data})
        
    except json.JSONDecodeError as e:
        return jsonify({'error': 'Couldn\'t parse the recipe from that text. Try pasting just the ingredients and instructions.'}), 500
    except Exception as e:
        print(f"Error parsing recipe text: {str(e)}")
        return jsonify({'error': f'Failed to parse recipe: {str(e)}'}), 500


@app.route('/api/import-recipe-url', methods=['POST'])
def import_recipe_url():
    try:
        data = request.get_json()
        url = data.get('url', '').strip() if data else ''
        
        if not url:
            return jsonify({'error': 'No URL provided'}), 400
        
        if not re.match(r'^https?://', url):
            return jsonify({'error': 'Please enter a valid URL starting with http:// or https://'}), 400
        
        from urllib.parse import urlparse
        import socket
        
        parsed = urlparse(url)
        if parsed.scheme not in ('http', 'https'):
            return jsonify({'error': 'Only http and https URLs are supported.'}), 400
        if not parsed.hostname:
            return jsonify({'error': 'Invalid URL.'}), 400
        if parsed.username or parsed.password:
            return jsonify({'error': 'URLs with credentials are not supported.'}), 400
        
        try:
            resolved_ips = socket.getaddrinfo(parsed.hostname, None)
            for family, stype, proto, canonname, sockaddr in resolved_ips:
                ip = sockaddr[0]
                import ipaddress
                ip_obj = ipaddress.ip_address(ip)
                if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved:
                    return jsonify({'error': 'Cannot fetch from private or internal addresses.'}), 400
        except socket.gaierror:
            return jsonify({'error': 'Couldn\'t resolve that domain. Please check the URL.'}), 400
        
        print(f"🔗 Fetching recipe from URL: {url}")
        
        try:
            headers = {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
                'Accept-Encoding': 'gzip, deflate, br',
                'Cache-Control': 'no-cache',
                'Pragma': 'no-cache',
                'Sec-Ch-Ua': '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
                'Sec-Ch-Ua-Mobile': '?0',
                'Sec-Ch-Ua-Platform': '"Windows"',
                'Sec-Fetch-Dest': 'document',
                'Sec-Fetch-Mode': 'navigate',
                'Sec-Fetch-Site': 'none',
                'Sec-Fetch-User': '?1',
                'Upgrade-Insecure-Requests': '1',
                'Referer': f'{parsed.scheme}://{parsed.hostname}/',
            }
            resp = requests.get(url, headers=headers, timeout=15, allow_redirects=True, stream=True)
            resp.raise_for_status()
            
            content_type = resp.headers.get('Content-Type', '')
            if 'text/html' not in content_type and 'text/plain' not in content_type and 'application/xhtml' not in content_type:
                resp.close()
                return jsonify({'error': 'That URL doesn\'t appear to be a web page. Try pasting the recipe text instead.'}), 400
            
            max_bytes = 2 * 1024 * 1024
            page_html = resp.text[:max_bytes]
            resp.close()
        except requests.exceptions.Timeout:
            return jsonify({'error': 'The page took too long to load. Please try again or paste the recipe text instead.'}), 400
        except requests.exceptions.ConnectionError:
            return jsonify({'error': 'Couldn\'t connect to that website. Please check the URL and try again.'}), 400
        except requests.exceptions.HTTPError as e:
            status_code = e.response.status_code if e.response is not None else 0
            if status_code == 403:
                try:
                    retry_headers = dict(headers)
                    retry_headers['Cookie'] = ''
                    retry_headers.pop('Referer', None)
                    retry_headers['Sec-Fetch-Site'] = 'cross-site'
                    resp = requests.get(url, headers=retry_headers, timeout=15, allow_redirects=True, stream=True)
                    resp.raise_for_status()
                    content_type = resp.headers.get('Content-Type', '')
                    if 'text/html' not in content_type and 'text/plain' not in content_type and 'application/xhtml' not in content_type:
                        resp.close()
                        return jsonify({'error': 'That URL doesn\'t appear to be a web page. Try pasting the recipe text instead.'}), 400
                    page_html = resp.text[:max_bytes]
                    resp.close()
                except Exception:
                    return jsonify({'error': f'This website blocked the request ({status_code}). Try pasting the recipe text instead.'}), 400
            else:
                return jsonify({'error': f'The page returned an error ({status_code}). Try pasting the recipe text instead.'}), 400
        except Exception as e:
            return jsonify({'error': 'Couldn\'t load that page. Try pasting the recipe text instead.'}), 400
        
        page_text = sanitize_html_for_ai(page_html)
        
        if len(page_text) < 50:
            return jsonify({'error': 'The page doesn\'t seem to contain enough content. Try pasting the recipe text instead.'}), 400
        
        max_chars = 12000
        if len(page_text) > max_chars:
            page_text = page_text[:max_chars]
        
        result = extract_recipe_from_text(page_text)
        if not result:
            return jsonify({'error': 'No response from AI'}), 500
        
        recipe_data = json.loads(result)
        
        if 'ingredients' not in recipe_data:
            recipe_data['ingredients'] = []
        
        unit_abbreviations = {
            'tablespoon': 'tbsp', 'tablespoons': 'tbsp',
            'teaspoon': 'tsp', 'teaspoons': 'tsp',
            'gram': 'g', 'grams': 'g',
            'kilogram': 'kg', 'kilograms': 'kg',
            'milliliter': 'ml', 'milliliters': 'ml', 'millilitres': 'ml',
            'liter': 'L', 'liters': 'L', 'litre': 'L', 'litres': 'L',
            'ounce': 'oz', 'ounces': 'oz',
            'pound': 'lb', 'pounds': 'lb',
            'cup': 'cup', 'cups': 'cups',
            'packet': 'pack', 'packets': 'pack', 'package': 'pack', 'packages': 'pack',
        }
        for ing in recipe_data.get('ingredients', []):
            unit = ing.get('unit', '')
            if unit.lower() in unit_abbreviations:
                ing['unit'] = unit_abbreviations[unit.lower()]
        
        if 'instructions' not in recipe_data:
            recipe_data['instructions'] = []
        if 'title' not in recipe_data or not recipe_data['title']:
            recipe_data['title'] = 'Untitled Recipe'
        if 'cookingTime' not in recipe_data:
            recipe_data['cookingTime'] = None
        if not recipe_data.get('servings'):
            recipe_data['servings'] = 2
        if 'notes' not in recipe_data:
            recipe_data['notes'] = []
        elif isinstance(recipe_data['notes'], str):
            notes_str = recipe_data['notes'].strip()
            if notes_str:
                import re as re_notes
                if re_notes.search(r'(?:^|\n)\s*(?:\d+[.):]|\-|\•|\*)', notes_str):
                    notes_list = re_notes.split(r'\s*(?:\n\s*)?(?:\d+[.):]|\-|\•|\*)\s*', notes_str)
                else:
                    notes_list = re_notes.split(r'(?<=[.!?])\s+(?=[A-Z])', notes_str)
                recipe_data['notes'] = [n.strip() for n in notes_list if n.strip()]
            else:
                recipe_data['notes'] = []
        
        for ing in recipe_data.get('ingredients', []):
            if 'name' not in ing or not ing['name']:
                ing['name'] = 'unknown ingredient'
            if 'quantity' not in ing:
                ing['quantity'] = 0
            if 'unit' not in ing:
                ing['unit'] = ''
        
        if not recipe_data.get('ingredients'):
            return jsonify({'error': 'Couldn\'t extract a recipe from this link. Try pasting the recipe text instead.'}), 400
        
        return jsonify({'success': True, 'recipe': recipe_data})
        
    except json.JSONDecodeError:
        return jsonify({'error': 'Couldn\'t extract a recipe from this link. Try pasting the recipe text instead.'}), 500
    except Exception as e:
        print(f"Error importing recipe from URL: {str(e)}")
        return jsonify({'error': 'Couldn\'t extract a recipe from this link. Try pasting the recipe text instead.'}), 500


def sanitize_html_for_ai(html_content):
    html_content = re.sub(r'<script[^>]*>.*?</script>', '', html_content, flags=re.DOTALL | re.IGNORECASE)
    html_content = re.sub(r'<style[^>]*>.*?</style>', '', html_content, flags=re.DOTALL | re.IGNORECASE)
    html_content = re.sub(r'<nav[^>]*>.*?</nav>', '', html_content, flags=re.DOTALL | re.IGNORECASE)
    html_content = re.sub(r'<footer[^>]*>.*?</footer>', '', html_content, flags=re.DOTALL | re.IGNORECASE)
    html_content = re.sub(r'<header[^>]*>.*?</header>', '', html_content, flags=re.DOTALL | re.IGNORECASE)
    html_content = re.sub(r'<!--.*?-->', '', html_content, flags=re.DOTALL)
    html_content = re.sub(r'<[^>]+>', ' ', html_content)
    html_content = re.sub(r'&nbsp;', ' ', html_content)
    html_content = re.sub(r'&amp;', '&', html_content)
    html_content = re.sub(r'&lt;', '<', html_content)
    html_content = re.sub(r'&gt;', '>', html_content)
    html_content = re.sub(r'&#\d+;', '', html_content)
    html_content = re.sub(r'&\w+;', '', html_content)
    html_content = re.sub(r'\s+', ' ', html_content)
    lines = [line.strip() for line in html_content.split('\n') if line.strip()]
    return '\n'.join(lines).strip()


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=2, max=30),
    retry=retry_if_exception(is_rate_limit_error),
    reraise=True
)
def extract_recipe_from_text(text):
    prompt = """You are a recipe parser. Extract a structured recipe from the following pasted text. The text may be messy — it could include blog content, story text, ads, or poorly formatted ingredient lists. Your job is to extract ONLY the recipe data.

Return a JSON object:
{
    "title": "Recipe name (extract from text or infer from ingredients)",
    "cookingTime": number (in minutes, null if not mentioned),
    "servings": number (as stated, null if not mentioned),
    "ingredients": [
        {"name": "ingredient name ONLY - no quantity, no unit", "quantity": number or 0, "unit": "unit or empty string"}
    ],
    "instructions": ["Step 1...", "Step 2...", ...],
    "notes": ["Note 1", "Note 2"]
}

RULES:

1. REMOVE FLUFF: Strip any blog text, stories, personal anecdotes, ads, or non-recipe content.

2. DEDUPLICATE: Remove any repeated ingredient or instruction lines.

3. SPLIT each ingredient into separate fields:
   - "name": ingredient name ONLY (no numbers, no units)
   - "quantity": just the number (0 if none)
   - "unit": unit abbreviation (empty string if none)
   
   Examples:
   "1 onion diced" → name:"onion", quantity:1, unit:""
   "onion – 1" → name:"onion", quantity:1, unit:""
   "2 cups flour" → name:"flour", quantity:2, unit:"cups"
   "salt to taste" → name:"salt", quantity:0, unit:""
   "1½ tbs soy sauce" → name:"soy sauce", quantity:1.5, unit:"tbs"
   "200g chicken breast" → name:"chicken breast", quantity:200, unit:"g"

4. NORMALIZE units where clear:
   - "tablespoon"/"tbsp"/"tbs" → "tbsp"
   - "teaspoon"/"tsp" → "tsp"
   - Keep ambiguous units as-is

5. HANDLE MESSY FORMATS:
   - Ingredients with dashes, bullets, numbers, or no formatting
   - Mixed quantity formats: "1/2", "½", "0.5" all → 0.5
   - Preparation notes in ingredient names should be stripped (diced, chopped, minced)
   
6. INSTRUCTIONS: Clean up into clear, sequential numbered steps. Remove step numbers from the text itself.

7. Keep UNKNOWN values as null rather than guessing.

8. NOTES: Extract any tips, variations, or storage instructions as separate array elements.

Return ONLY valid JSON, no other text."""

    print(f"📋 Parsing pasted recipe text ({len(text)} chars)...")
    
    response = openai_client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {
                "role": "user",
                "content": f"{prompt}\n\n---\nRECIPE TEXT TO PARSE:\n---\n{text}"
            }
        ],
        max_tokens=4096,
        temperature=0,
        response_format={"type": "json_object"}
    )
    
    result = response.choices[0].message.content
    print(f"📝 Parsed recipe: {result[:500]}...")
    
    return result


def normalize_query(query):
    """Normalize query for cache key: lowercase, trim, collapse spaces"""
    if not query:
        return ""
    return re.sub(r'\s+', ' ', query.lower().strip())


def calculate_relevance_score(query, food_description):
    """Calculate relevance score between query and USDA result (0-100)"""
    if not query or not food_description:
        return 0
    
    query_lower = query.lower()
    desc_lower = food_description.lower()
    
    # Extract meaningful words (filter out common descriptors)
    skip_words = {'fresh', 'raw', 'cooked', 'dried', 'frozen', 'organic', 'natural', 
                  'pure', 'unsalted', 'salted', 'melted', 'chopped', 'minced', 'diced',
                  'sliced', 'crushed', 'ground', 'whole', 'extra', 'virgin', 'light',
                  'freshly', 'squeezed', 'cracked', 'sea', 'flakes', 'skin', 'on',
                  'fillets', 'fillet', 'boneless', 'skinless', 'optional'}
    
    query_words = [w for w in re.findall(r'\b[a-z]+\b', query_lower) if len(w) > 2 and w not in skip_words]
    desc_words = set(re.findall(r'\b[a-z]+\b', desc_lower))
    
    if not query_words:
        return 50  # Neutral score if no meaningful query words
    
    # Count matching words
    matches = sum(1 for w in query_words if w in desc_words or any(w in dw for dw in desc_words))
    match_ratio = matches / len(query_words)
    
    # Bonus for exact substring match of key ingredient
    primary_ingredient = query_words[0] if query_words else ''
    if primary_ingredient and primary_ingredient in desc_lower:
        match_ratio += 0.3
    
    # Penalty for clearly wrong categories
    wrong_categories = [
        ('butter', ['yogurt', 'toddler', 'baby', 'cereal', 'cookie', 'cracker']),
        ('salt', ['almond', 'nut', 'chip', 'cracker', 'pretzel', 'popcorn']),
        ('garlic', ['grapefruit', 'grape', 'juice', 'fruit']),
        ('pepper', ['jerky', 'beef', 'meat', 'sausage', 'snack']),
        ('honey', ['cereal', 'cracker', 'cookie', 'snack', 'bar']),
        ('salmon', ['salami', 'sausage']),
        ('oil', ['supplement', 'capsule', 'pill', 'vitamin']),
        ('lemon', ['lemonade', 'drink', 'beverage', 'soda']),
        ('oregano', ['pizza', 'sauce', 'pasta']),
        ('paprika', ['chip', 'snack', 'cracker']),
        # CRITICAL: Prevent fruits/vegetables from matching their oil versions
        ('avocado', ['oil, avocado', 'avocado oil', 'oil avocado']),
        ('coconut', ['coconut oil', 'oil, coconut']),
        ('sesame', ['sesame oil', 'oil, sesame']),
    ]
    
    # Extra check: if query is a fruit/vegetable, reject oil matches
    produce_items = ['avocado', 'coconut', 'sesame', 'walnut', 'almond', 'peanut', 
                     'sunflower', 'corn', 'canola', 'soybean', 'grape', 'flax']
    for produce in produce_items:
        if produce in query_lower and 'oil' not in query_lower:
            # Query is for the produce itself, not oil
            if 'oil' in desc_lower:
                match_ratio -= 0.8  # Heavy penalty for oil when querying produce
    
    for ingredient, bad_words in wrong_categories:
        if ingredient in query_lower:
            for bad in bad_words:
                if bad in desc_lower:
                    match_ratio -= 0.5  # Heavy penalty
                    break
    
    # Penalty for foods with added fat (prefer plain versions)
    # These words indicate prepared/fried versions that add hidden fat
    added_fat_indicators = ['fried', 'sauteed', 'sautéed', 'pan-fried', 'deep-fried', 
                            'in oil', 'with oil', 'with butter', 'buttered', 'creamed',
                            'au gratin', 'breaded', 'battered']
    
    # Only penalize if query doesn't explicitly mention cooking method
    query_mentions_cooking = any(cook in query_lower for cook in ['fried', 'sauteed', 'buttered', 'creamed'])
    if not query_mentions_cooking:
        for indicator in added_fat_indicators:
            if indicator in desc_lower:
                match_ratio -= 0.3  # Prefer plain version
                break
    
    # Bonus for raw/plain versions when querying basic ingredients
    plain_indicators = ['raw', 'fresh', 'plain', 'unsalted', 'uncooked']
    basic_ingredients = ['chicken', 'beef', 'pork', 'fish', 'salmon', 'rice', 'pasta', 
                         'vegetable', 'broccoli', 'carrot', 'potato', 'onion', 'garlic']
    
    is_basic = any(basic in query_lower for basic in basic_ingredients)
    if is_basic:
        for plain in plain_indicators:
            if plain in desc_lower:
                match_ratio += 0.1  # Small bonus for plain versions
                break
    
    # Cap score at 100
    score = min(100, max(0, int(match_ratio * 100)))
    return score


def find_best_usda_match(query, foods):
    """Find the best matching food from USDA results using relevance scoring"""
    if not foods:
        return None
    
    best_match = None
    best_score = -1
    
    for food in foods:
        desc = food.get('description', '')
        score = calculate_relevance_score(query, desc)
        
        # Prefer Foundation or SR Legacy data types (more reliable)
        data_type = food.get('dataType', '')
        if data_type in ['Foundation', 'SR Legacy']:
            score += 10
        
        if score > best_score:
            best_score = score
            best_match = food
    
    # Reject if score is too low (likely wrong match)
    if best_score < 25:
        return None
    
    return best_match


def extract_nutrients(food_item):
    """Extract key nutrients from a USDA food item (all values per 100g)"""
    nutrients = {}
    nutrient_mapping = {
        'Protein': 'protein_g_per_100g',
        'Total lipid (fat)': 'fat_g_per_100g',
        'Carbohydrate, by difference': 'carb_g_per_100g'
    }
    
    for nutrient in food_item.get('foodNutrients', []):
        name = nutrient.get('nutrientName', '')
        unit = nutrient.get('unitName', '').upper()
        
        if 'Energy' in name:
            if unit == 'KCAL':
                nutrients['kcal_per_100g'] = nutrient.get('value')
            continue
        
        for key, field in nutrient_mapping.items():
            if key in name:
                nutrients[field] = nutrient.get('value')
                break
    
    if 'kcal_per_100g' not in nutrients:
        for nutrient in food_item.get('foodNutrients', []):
            name = nutrient.get('nutrientName', '')
            unit = nutrient.get('unitName', '').upper()
            if 'Energy' in name and unit == 'KJ':
                nutrients['kcal_per_100g'] = round(nutrient.get('value', 0) / 4.184, 1)
                break
    
    return nutrients


@app.route('/api/nutrition/search', methods=['GET'])
def nutrition_search():
    """Search USDA FoodData Central for nutrition info"""
    query = request.args.get('q', '').strip()
    
    if not query:
        return jsonify({'error': 'Query parameter "q" is required'}), 400
    
    if not USDA_API_KEY:
        return jsonify({
            'error': 'USDA API key not configured',
            'fallback': True
        }), 500
    
    # Check cache first
    cache_key = normalize_query(query)
    if cache_key in nutrition_cache:
        cached = nutrition_cache[cache_key].copy()
        cached['cached'] = True
        return jsonify(cached)
    
    try:
        # Call USDA FoodData Central API with more results for better matching
        response = requests.get(
            USDA_API_URL,
            params={
                'query': query,
                'pageSize': 15,  # Get more candidates for scoring
                'api_key': USDA_API_KEY
            },
            timeout=10
        )
        
        if response.status_code != 200:
            return jsonify({
                'error': f'USDA API returned status {response.status_code}',
                'fallback': True
            }), 500
        
        data = response.json()
        foods = data.get('foods', [])
        
        if not foods:
            return jsonify({
                'error': 'No results found',
                'query': query,
                'fallback': True
            }), 404
        
        # Find best match using relevance scoring (not just first result)
        best_match = find_best_usda_match(query, foods)
        
        if not best_match:
            return jsonify({
                'error': 'No relevant match found',
                'query': query,
                'fallback': True
            }), 404
        
        nutrients = extract_nutrients(best_match)
        
        result = {
            'query': query,
            'matched_description': best_match.get('description', ''),
            'fdc_id': best_match.get('fdcId'),
            'kcal_per_100g': nutrients.get('kcal_per_100g'),
            'protein_g_per_100g': nutrients.get('protein_g_per_100g'),
            'fat_g_per_100g': nutrients.get('fat_g_per_100g'),
            'carb_g_per_100g': nutrients.get('carb_g_per_100g'),
            'source': 'USDA FoodData Central',
            'cached': False
        }
        
        # Cache the result
        nutrition_cache[cache_key] = result
        
        return jsonify(result)
        
    except requests.exceptions.Timeout:
        return jsonify({
            'error': 'USDA API request timed out',
            'fallback': True
        }), 504
    except requests.exceptions.RequestException as e:
        return jsonify({
            'error': f'USDA API request failed: {str(e)}',
            'fallback': True
        }), 500
    except Exception as e:
        return jsonify({
            'error': f'Unexpected error: {str(e)}',
            'fallback': True
        }), 500


@app.route('/api/transcribe', methods=['POST'])
def transcribe_audio():
    """Transcribe audio using OpenAI Whisper API - fallback for Safari"""
    import io
    import tempfile
    import subprocess
    import os
    
    try:
        if 'audio' not in request.files:
            return jsonify({'error': 'No audio file provided'}), 400
        
        audio_file = request.files['audio']
        original_filename = audio_file.filename or 'audio.webm'
        content_type = audio_file.content_type or ''
        audio_data = audio_file.read()
        
        if len(audio_data) == 0:
            return jsonify({'error': 'Empty audio file'}), 400
        
        # Check if this is Safari's MP4/AAC format that needs conversion
        needs_conversion = (
            content_type.startswith('audio/mp4') or
            content_type.startswith('audio/aac') or
            original_filename.endswith('.m4a') or
            original_filename.endswith('.mp4')
        )
        
        wav_file_path = None
        
        if needs_conversion:
            # Save to temp files for ffmpeg conversion
            temp_dir = tempfile.mkdtemp()
            input_path = os.path.join(temp_dir, 'input.m4a')
            output_path = os.path.join(temp_dir, 'output.wav')
            
            with open(input_path, 'wb') as f:
                f.write(audio_data)
            
            try:
                # Convert to WAV PCM 16-bit, mono, 16kHz using ffmpeg
                result = subprocess.run([
                    'ffmpeg', '-y', '-i', input_path,
                    '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le',
                    output_path
                ], capture_output=True, text=True, timeout=30)
                
                if result.returncode != 0 or not os.path.exists(output_path):
                    return jsonify({'error': 'Audio conversion failed'}), 500
                
                wav_file_path = output_path
                    
            except subprocess.TimeoutExpired:
                return jsonify({'error': 'Audio conversion timed out'}), 500
            except Exception as conv_error:
                return jsonify({'error': f'Conversion error: {str(conv_error)}'}), 500
        else:
            # Non-Safari format, use as-is
            ext = original_filename.split('.')[-1].lower() if '.' in original_filename else 'webm'
            wav_data = audio_data
        
        # Use direct OpenAI API key for Whisper (not Replit AI integration)
        whisper_api_key = os.environ.get("OPENAI_API_KEY")
        if not whisper_api_key:
            return jsonify({'error': 'OpenAI API key not configured'}), 500
        
        whisper_params = {
            "model": "whisper-1",
            "language": "en",
            "temperature": "0",
            "response_format": "verbose_json",
            "prompt": "Grocery list items: bread, milk, eggs, cheese, chicken, rice, pasta, tomatoes, onions, garlic, butter, apples, bananas, oranges, lettuce, carrots, potatoes, yogurt, cereal, flour, sugar, oil, vinegar, soy sauce, cream, mushrooms, peppers, spinach, broccoli, salmon"
        }
        
        # Send to Whisper API
        if wav_file_path and os.path.exists(wav_file_path):
            with open(wav_file_path, 'rb') as upload_file:
                whisper_response = requests.post(
                    "https://api.openai.com/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {whisper_api_key}"},
                    files={"file": ("audio.wav", upload_file, "audio/wav")},
                    data=whisper_params,
                    timeout=60
                )
            
            if whisper_response.status_code != 200:
                return jsonify({'error': f'Whisper API error: {whisper_response.status_code}'}), 500
            
            result = whisper_response.json()
        else:
            # Fallback for non-conversion path (Chrome WebM)
            audio_buffer = io.BytesIO(wav_data)
            ext = original_filename.split('.')[-1].lower() if '.' in original_filename else 'webm'
            mime_map = {'webm': 'audio/webm', 'mp3': 'audio/mpeg', 'wav': 'audio/wav'}
            mime = mime_map.get(ext, 'audio/webm')
            
            whisper_response = requests.post(
                "https://api.openai.com/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {whisper_api_key}"},
                files={"file": (f"audio.{ext}", audio_buffer, mime)},
                data=whisper_params,
                timeout=60
            )
            
            if whisper_response.status_code != 200:
                return jsonify({'error': f'Whisper API error: {whisper_response.status_code}'}), 500
            
            result = whisper_response.json()
        
        segments = result.get('segments', [])
        if segments:
            all_no_speech = all(seg.get('no_speech_prob', 0) > 0.8 for seg in segments)
            if all_no_speech:
                print(f"[Whisper] Rejected: all segments have high no_speech_prob")
                return jsonify({'error': 'No speech detected', 'transcript': ''}), 200
        
        transcript = result.get('text', '').strip()
        
        import re
        transcript_clean = re.sub(r'[^\w\s]', '', transcript.lower()).strip()
        
        if not transcript or not transcript_clean:
            return jsonify({'error': 'No speech detected', 'transcript': ''}), 200
        
        print(f"[Whisper] Raw transcript: {transcript}")
        
        hallucination_exact = {
            'subscribe', 'like and subscribe',
            'the end', 'music', 'applause', 'silence', 'laughter',
            'foreign', 'inaudible', 'unintelligible',
        }
        
        if transcript_clean in hallucination_exact:
            print(f"[Whisper] Rejected hallucination (exact): {transcript_clean}")
            return jsonify({'error': 'No speech detected', 'transcript': ''}), 200
        
        hallucination_contains = [
            'thank you', 'thanks for', 'watching', 'subscribe',
            'see you next', 'welcome back', 'welcome to',
            'goodbye', 'bye bye', 'see ya',
            'love you', 'take care',
            'hello everyone', 'hey everyone', 'hi everyone',
            'hey guys', 'hi guys', 'hello guys',
        ]
        
        for phrase in hallucination_contains:
            if phrase in transcript_clean:
                print(f"[Whisper] Rejected hallucination (contains '{phrase}'): {transcript_clean}")
                return jsonify({'error': 'No speech detected', 'transcript': ''}), 200
        
        short_fillers = {
            'um', 'uh', 'okay', 'ok', 'oh', 'ah', 'hmm', 'hm', 'mm', 'mhm',
            'yeah', 'yep', 'yup', 'yes', 'no', 'nope', 'nah',
            'hi', 'hello', 'hey', 'yo', 'huh', 'what', 'right',
        }
        if transcript_clean in short_fillers:
            print(f"[Whisper] Rejected filler: {transcript_clean}")
            return jsonify({'error': 'No speech detected', 'transcript': ''}), 200
        
        if len(transcript_clean) < 2:
            return jsonify({'error': 'No speech detected', 'transcript': ''}), 200
        
        words = transcript_clean.split()
        if len(words) >= 4 and len(set(words)) == 1:
            print(f"[Whisper] Rejected repetition: {transcript_clean}")
            return jsonify({'error': 'No speech detected', 'transcript': ''}), 200
        
        print(f"[Whisper] Accepted transcript: {transcript}")
        return jsonify({'transcript': transcript})
        
    except Exception as e:
        return jsonify({'error': f'Transcription failed: {str(e)}'}), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=False)
