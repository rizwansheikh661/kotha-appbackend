const Category = require('../models/Category');
const path = require('path');

exports.getCategories = async (req, res) => {
  try {
    const categories = await Category.find({ $or: [{ userId: req.user.userId }, { isStatic: true }] }).sort({ createdAt: 1 });
    res.json({ status: true, data: categories , message: 'Categories fetched successfully' });
  } catch (err) {
    console.error('getCategories error', err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.createCategory = async (req, res) => {
  try {
    const { title, description } = req.body || {};
    const file = req.file;
    const imageFromBody = req.body && req.body.image;

    let image;
    if (file) {
      try {
        const uploaderPath = path.join(__dirname, '..', 'utils', 'customUploader.js');
        const uploaderModule = require(uploaderPath);
        const customUploader = uploaderModule && uploaderModule.default ? uploaderModule.default : uploaderModule;
        const uploadedUrl = await customUploader({ file: req.file, folder: 'categories' });
        if (uploadedUrl) image = uploadedUrl;
      } catch (e) {
        console.error('category image upload error', e);
        image = req.file.path ? req.file.path.replace(/\\/g, '/') : `/uploads/${file.filename}`;
      }
    } else {
      image = imageFromBody;
    }

    if (!title || !image)
      return res.status(400).json({ message: 'title and image required' });

    const category = new Category({ title, image, description, userId: req.user.userId, isStatic: false });
    await category.save();
    res.json({ status: true, data: category, message: 'Category created successfully' });
  } catch (err) {
    console.error('createCategory error', err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const { id } = req.query || req.params;
    const category = await Category.findById(id);
    if (!category || (category.userId && category.userId.toString() !== req.user.userId.toString())) 
      return res.status(404).json({ message: 'Category not found' }); 
    if (category.isStatic) 
      return res.status(400).json({ message: 'Cannot delete static category' });
    await Category.findByIdAndDelete(id);
    res.json({ message: 'Category deleted successfully' });
  } catch (err) {
    console.error('deleteCategory error', err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.updateCategory = async (req, res) => {
  try {
    const { title, description, id} = req.body || {};
    const file = req.file;
    const imageFromBody = req.body && req.body.image;
    const category = await Category.findById(id);
    if (!category || (category.userId && category.userId.toString() !== req.user.userId.toString())) 
      return res.status(404).json({ message: 'Category not found' }); 
    if (category.isStatic) 
      return res.status(400).json({ message: 'Cannot update static category' });
    let image;
    if (file) {
      try {
        const uploaderPath = path.join(__dirname, '..', 'utils', 'customUploader.js');
        const uploaderModule = require(uploaderPath);
        const customUploader = uploaderModule && uploaderModule.default ? uploaderModule.default : uploaderModule;
        const uploadedUrl = await customUploader({ file: req.file, folder: 'categories' });
        if (uploadedUrl) image = uploadedUrl;
      } catch (e) {
        console.error('category image upload error', e);
        image = req.file.path ? req.file.path.replace(/\\/g, '/') : `/uploads/${file.filename}`;
      }
    } else {
      image = imageFromBody || category.image;
    }
    category.title = title || category.title;
    category.description = description || category.description;
    category.image = image;
    await category.save();
    res.json({ status: true, data: category, message: 'Category updated successfully' });
  } catch (err) {
    console.error('updateCategory error', err);
    res.status(500).json({ message: 'Server error' });
  }
};