const express = require('express');
const router = express.Router();
const rulesController = require('../conteoller/rulesController..js');
const auth = require('../middleware/authMiddleware..js');

router.post('/', auth, rulesController.addRules);
router.get('/', auth, rulesController.getAllRules);
router.get('/:id', auth, rulesController.getRulesById);
router.post('/update', auth, rulesController.updateRules);
router.post('/delete', auth, rulesController.deleteRules);
module.exports = router;
