/**
 * Categories Routes
 * 
 * API endpoints para gestionar categorías unificadas
 * (skills, task_types, reward_types, time_slots)
 */

import express from 'express';
import {
  getAllCategories,
  getCategoriesByType,
  getCategoryById,
  insertCategory,
  updateCategory,
  deleteCategory
} from '../database/database.js';
import type { Category } from '../types.js';

const router = express.Router();

// ============================================
// GET /api/categories
// Obtener todas las categorías
// ============================================
router.get('/', async (req, res) => {
  try {
    const categories = await getAllCategories();
    res.json(categories);
  } catch (error) {
    console.error('Error fetching categories:', error);
    res.status(500).json({ error: 'Error al obtener categorías' });
  }
});

// ============================================
// GET /api/categories/:type
// Obtener categorías por tipo (skill, task_type, reward_type, time_slot)
// ============================================
router.get('/:type', async (req, res) => {
  try {
    const { type } = req.params;
    
    if (!['skill', 'task_type', 'reward_type', 'time_slot'].includes(type)) {
      return res.status(400).json({ 
        error: 'Tipo inválido. Debe ser: skill, task_type, reward_type, o time_slot' 
      });
    }
    
    const categories = await getCategoriesByType(type as 'skill' | 'task_type' | 'reward_type' | 'time_slot');
    res.json(categories);
  } catch (error) {
    console.error(`Error fetching categories by type ${req.params.type}:`, error);
    res.status(500).json({ error: 'Error al obtener categorías por tipo' });
  }
});

// ============================================
// GET /api/categories/id/:id
// Obtener categoría por ID
// ============================================
router.get('/id/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const category = await getCategoryById(id);
    
    if (!category) {
      return res.status(404).json({ error: 'Categoría no encontrada' });
    }
    
    res.json(category);
  } catch (error) {
    console.error(`Error fetching category ${req.params.id}:`, error);
    res.status(500).json({ error: 'Error al obtener categoría' });
  }
});

// ============================================
// POST /api/categories
// Crear nueva categoría
// ============================================
router.post('/', async (req, res) => {
  try {
    const { id, name, emoji, type, applicableTo, orderIndex, metadata } = req.body as Partial<Category>;
    
    // Validaciones
    if (!id || !name || !emoji || !type || !applicableTo) {
      return res.status(400).json({ 
        error: 'Campos requeridos: id, name, emoji, type, applicableTo' 
      });
    }
    
    if (!['skill', 'task_type', 'reward_type', 'time_slot'].includes(type)) {
      return res.status(400).json({ 
        error: 'type debe ser: skill, task_type, reward_type, o time_slot' 
      });
    }
    
    if (!['tasks', 'rewards', 'both'].includes(applicableTo)) {
      return res.status(400).json({ 
        error: 'applicableTo debe ser: tasks, rewards, o both' 
      });
    }
    
    await insertCategory(
      id,
      name,
      emoji,
      type,
      applicableTo,
      orderIndex || 0,
      metadata
    );
    
    const newCategory = await getCategoryById(id);
    res.status(201).json(newCategory);
  } catch (error) {
    console.error('Error creating category:', error);
    res.status(500).json({ error: 'Error al crear categoría' });
  }
});

// ============================================
// PUT /api/categories/:id
// Actualizar categoría existente
// ============================================
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, emoji, orderIndex, metadata } = req.body;
    
    // Verificar que existe
    const existing = await getCategoryById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Categoría no encontrada' });
    }
    
    // Validaciones
    if (!name || !emoji) {
      return res.status(400).json({ 
        error: 'Campos requeridos: name, emoji' 
      });
    }
    
    await updateCategory(
      id,
      name,
      emoji,
      orderIndex !== undefined ? orderIndex : existing.orderIndex || 0,
      metadata
    );
    
    const updatedCategory = await getCategoryById(id);
    res.json(updatedCategory);
  } catch (error) {
    console.error(`Error updating category ${req.params.id}:`, error);
    res.status(500).json({ error: 'Error al actualizar categoría' });
  }
});

// ============================================
// DELETE /api/categories/:id
// Eliminar categoría
// ============================================
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Verificar que existe
    const existing = await getCategoryById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Categoría no encontrada' });
    }
    
    await deleteCategory(id);
    res.json({ message: 'Categoría eliminada exitosamente' });
  } catch (error) {
    console.error(`Error deleting category ${req.params.id}:`, error);
    res.status(500).json({ error: 'Error al eliminar categoría' });
  }
});

export default router;
