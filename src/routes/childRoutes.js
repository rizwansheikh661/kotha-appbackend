const express = require('express');
const router = express.Router();
const childController = require('../conteoller/childController');
const auth = require('../middleware/authMiddleware..js');
const { upload } = require('../middleware/multer');

router.post('/', auth, upload.single('avatar'), childController.createChild);
router.get('/', auth, childController.listChildren);
router.get('/get-listfamily', auth, childController.listfamily);
router.get('/me', auth, childController.getChildProfile);
router.get('/me/family-list', auth, childController.getFamilyList);
router.get('/rules', auth, childController.getRules);

router.post('/login-by-code', childController.childLogin);

router.get('/parent-or-children', auth, childController.getParentOrChildren);

module.exports = router;
