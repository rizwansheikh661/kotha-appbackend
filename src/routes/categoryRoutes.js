const express = require('express');
const router = express.Router();
const categoryController = require('../conteoller/categoryController');
const authMiddleware = require('../middleware/authMiddleware..js');
const { uploadSingle } = require('../middleware/multer');

router.get('/', authMiddleware, categoryController.getCategories);
router.post('/', authMiddleware, uploadSingle('image'), 
categoryController.createCategory);
router.delete('/', authMiddleware, categoryController.deleteCategory);
router.put('/', authMiddleware, uploadSingle('image'), 
categoryController.updateCategory);

module.exports = router;
