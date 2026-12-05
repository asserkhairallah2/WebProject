import { query } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';

function mapCategory(row) {
  return {
    id: Number(row.id),
    name: row.name,
    nameAr: row.name_ar || row.name,
    icon: row.icon || 'book',
    description: row.description || null,
    descriptionAr: row.description_ar || row.description || null,
    booksCount: Number(row.books_count ?? 0),
  };
}

export async function listCategories() {
  const { rows } = await query(
    `SELECT c.id, c.name, c.name_ar, c.icon, c.description, c.description_ar,
            COUNT(b.id) FILTER (WHERE b.deleted_at IS NULL)::int AS books_count
     FROM categories c
     LEFT JOIN books b ON b.category_id = c.id
     GROUP BY c.id
     ORDER BY c.id ASC`
  );
  return rows.map(mapCategory);
}

export async function createCategory(payload) {
  const dup = await query('SELECT id FROM categories WHERE lower(btrim(name)) = lower(btrim($1))', [
    payload.name,
  ]);
  if (dup.rows.length) {
    throw new ApiError(409, 'CATEGORY_NAME_TAKEN', 'A category with this name already exists');
  }

  const { rows } = await query(
    `INSERT INTO categories (name, name_ar, icon, description, description_ar)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, name, name_ar, icon, description, description_ar, 0 AS books_count`,
    [payload.name, payload.nameAr, payload.icon || 'book', payload.description, payload.descriptionAr]
  );
  return mapCategory(rows[0]);
}

export async function updateCategory(categoryId, payload) {
  const id = Number(categoryId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Category not found');
  }

  const dup = await query(
    'SELECT id FROM categories WHERE lower(btrim(name)) = lower(btrim($1)) AND id <> $2',
    [payload.name, id]
  );
  if (dup.rows.length) {
    throw new ApiError(409, 'CATEGORY_NAME_TAKEN', 'A category with this name already exists');
  }

  const { rows } = await query(
    `UPDATE categories
     SET name = $1,
         name_ar = COALESCE($2, name_ar),
         icon = COALESCE($3, icon),
         description = $4,
         description_ar = COALESCE($5, description_ar)
     WHERE id = $6
     RETURNING id, name, name_ar, icon, description, description_ar,
       (SELECT COUNT(*)::int FROM books b WHERE b.category_id = categories.id AND b.deleted_at IS NULL) AS books_count`,
    [payload.name, payload.nameAr, payload.icon, payload.description, payload.descriptionAr, id]
  );

  if (!rows.length) {
    throw new ApiError(404, 'NOT_FOUND', 'Category not found');
  }
  return mapCategory(rows[0]);
}

export async function deleteCategory(categoryId) {
  const id = Number(categoryId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Category not found');
  }

  const exists = await query('SELECT id FROM categories WHERE id = $1', [id]);
  if (!exists.rows.length) {
    throw new ApiError(404, 'NOT_FOUND', 'Category not found');
  }

  // Block deletion if ANY books (including soft-deleted books referenced by history) belong to this category
  const booksRes = await query('SELECT COUNT(*)::int AS c FROM books WHERE category_id = $1', [id]);
  if (booksRes.rows[0].c > 0) {
    throw new ApiError(
      409,
      'CATEGORY_NOT_EMPTY',
      'This category still has books. Move or delete them first.'
    );
  }

  await query('DELETE FROM categories WHERE id = $1', [id]);
}
