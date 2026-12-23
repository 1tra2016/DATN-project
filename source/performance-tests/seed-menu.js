import http from 'k6/http';
import { fail } from 'k6';
import { API_URL, jsonParams } from './utils/config.js';
import { getAuthToken } from './utils/auth.js';
import { expectEnvelope } from './utils/helpers.js';

export const options = {
  vus: 1,
  iterations: 1,
};

const CATEGORY_SEEDS = [
  {
    name: 'Cà phê',
    description: 'Các món cà phê truyền thống và hiện đại',
  },
  {
    name: 'Trà trái cây',
    description: 'Trà trái cây tươi mát',
  },
  {
    name: 'Đá xay',
    description: 'Các món đá xay thơm béo',
  },
  {
    name: 'Bánh ngọt',
    description: 'Bánh ngọt phục vụ cùng đồ uống',
  },
  { name: 'Sinh tố', 
    description: 'Sinh tố trái cây' 
  },
];

const ITEM_SEEDS = [
  {
    category: 'Cà phê',
    name: 'Cà phê sữa',
    price: 29000,
    description: 'Cà phê sữa đá truyền thống',
  },
  {
    category: 'Cà phê',
    name: 'Cà phê đen',
    price: 25000,
    description: 'Cà phê đen đậm vị',
  },
  {
    category: 'Cà phê',
    name: 'Bạc xỉu',
    price: 32000,
    description: 'Cà phê pha sữa nhiều sữa',
  },
  {
    category: 'Cà phê',
    name: 'Cà phê muối',
    price: 35000,
    description: 'Cà phê đậm vị với lớp kem muối',
  },
  {
    category: 'Trà trái cây',
    name: 'Trà đào cam sả',
    price: 39000,
    description: 'Trà đào thơm với cam và sả',
  },
  {
    category: 'Trà trái cây',
    name: 'Trà vải',
    price: 37000,
    description: 'Trà vải thanh mát',
  },
  {
    category: 'Trà trái cây',
    name: 'Trà chanh dây',
    price: 37000,
    description: 'Trà chanh dây chua ngọt',
  },
  {
    category: 'Đá xay',
    name: 'Cacao đá xay',
    price: 45000,
    description: 'Cacao đá xay thơm béo',
  },
  {
    category: 'Đá xay',
    name: 'Matcha đá xay',
    price: 49000,
    description: 'Matcha đá xay thơm mát',
  },
  {
    category: 'Đá xay',
    name: 'Cookie đá xay',
    price: 49000,
    description: 'Cookie đá xay béo ngậy',
  },
  {
    category: 'Bánh ngọt',
    name: 'Tiramisu',
    price: 45000,
    description: 'Bánh tiramisu mềm mịn',
  },
  {
    category: 'Bánh ngọt',
    name: 'Bánh phô mai',
    price: 42000,
    description: 'Bánh phô mai thơm béo',
  },
  {
    category: 'Bánh ngọt',
    name: 'Croissant bơ',
    price: 35000,
    description: 'Croissant bơ giòn xốp',
  },
  {
    category: 'Sinh tố',
    name: 'Sinh tố xoài',
    price: 40000,
    description: 'Sinh tố xoài thơm ngon',
  },
  {
    category: 'Sinh tố',
    name: 'Sinh tố bơ',
    price: 42000,
    description: 'Sinh tố bơ béo ngậy',
  },
];

function normalizedName(value) {
  return String(value ?? '')
    .trim()
    .toLocaleLowerCase('vi-VN');
}

function loadCategories() {
  const response = http.get(`${API_URL}/categories`, {
    tags: { name: 'seed_categories_list' },
  });
  const categories = expectEnvelope(response, 200, 'seed categories');

  if (!Array.isArray(categories)) {
    fail('GET /api/categories did not return an array.');
  }

  return categories;
}

function loadItems(token) {
  const items = [];
  let page = 1;
  let totalPages = 1;

  do {
    const response = http.get(`${API_URL}/items?limit=100&page=${page}`, {
      ...jsonParams(token, 'seed_items_list'),
    });
    const data = expectEnvelope(response, 200, `seed items page ${page}`);

    if (!Array.isArray(data.items) || !Number.isInteger(data.totalPages)) {
      fail(`GET /api/items page ${page} did not return pagination data.`);
    }

    items.push(...data.items);
    totalPages = data.totalPages;
    page += 1;
  } while (page <= totalPages);

  return items;
}

function createCategory(token, seed) {
  const response = http.post(
    `${API_URL}/categories`,
    JSON.stringify(seed),
    jsonParams(token, 'seed_category_create'),
  );

  if (response.status === 409) {
    return null;
  }

  return expectEnvelope(response, 201, `create category ${seed.name}`);
}

function createItem(token, seed, categoryId) {
  const response = http.post(
    `${API_URL}/items`,
    JSON.stringify({
      name: seed.name,
      price: seed.price,
      categoryId,
      description: seed.description,
      isRemain: true,
    }),
    jsonParams(token, 'seed_item_create'),
  );

  return expectEnvelope(response, 201, `create item ${seed.name}`);
}

export function setup() {
  const token = getAuthToken();
  let categories = loadCategories();
  const existingCategoryNames = new Set(
    categories.map((category) => normalizedName(category.name)),
  );
  const createdCategories = [];

  for (const seed of CATEGORY_SEEDS) {
    const normalized = normalizedName(seed.name);
    if (existingCategoryNames.has(normalized)) {
      continue;
    }

    const created = createCategory(token, seed);
    if (created) {
      categories.push(created);
      existingCategoryNames.add(normalized);
      createdCategories.push(created.name);
    }
  }

  // Reload once so a 409 from a concurrent category creation is handled.
  categories = loadCategories();
  const categoriesByName = new Map(
    categories.map((category) => [
      normalizedName(category.name),
      category,
    ]),
  );
  const existingItems = loadItems(token);
  const existingItemNames = new Set(
    existingItems.map((item) => normalizedName(item.name)),
  );
  const createdItems = [];

  for (const seed of ITEM_SEEDS) {
    if (existingItemNames.has(normalizedName(seed.name))) {
      continue;
    }

    const category = categoriesByName.get(normalizedName(seed.category));
    if (!category) {
      fail(`Category "${seed.category}" was not found after seeding.`);
    }

    const created = createItem(token, seed, Number(category.id));
    existingItemNames.add(normalizedName(seed.name));
    createdItems.push(created.name);
  }
  
  const tables = expectEnvelope(
    http.get(`${API_URL}/tables`, jsonParams(token, 'seed_tables_list')),
    200,
    'list tables',
  );

  if (!Array.isArray(tables)) {
    fail('GET /api/tables did not return an array.');
  }

  const existingTables = new Set(tables.map((table) => normalizedName(table.name)));

  for (let i = 1; i <= 5; i++) {
    const name = `Bàn ${String(i).padStart(2, '0')}`;
    if (existingTables.has(normalizedName(name))) continue;

    expectEnvelope(
      http.post(
        `${API_URL}/tables`,
        JSON.stringify({ name, capacity: 4 }),
        jsonParams(token, 'seed_table_create'),
      ),
      201,
      `create table ${name}`,
    );
  }
  const summary = {
    createdCategories,
    createdItems,
    skippedCategories: CATEGORY_SEEDS.length - createdCategories.length,
    skippedItems: ITEM_SEEDS.length - createdItems.length,
  };

  console.log(
    `Menu seed completed: ${createdCategories.length} categories created, ` +
      `${createdItems.length} items created.`,
  );

  return summary;
}

export default function () {}
