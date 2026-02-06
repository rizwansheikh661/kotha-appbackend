const express = require('express');
const router = express.Router();
const challengesController = require('../conteoller/challengesController');
const auth = require('../middleware/authMiddleware..js');
const upload = require('../middleware/multer.js');

// parent creates and lists
router.post('/', auth, upload.uploadSingle('image'), challengesController.createChallenge);
router.get('/parent', auth, challengesController.listChallengesForParent);

// parent updates and deletes
router.put('/', auth, upload.uploadSingle('image'), challengesController.updateChallenge);
router.delete('/:challengeId', auth, challengesController.deleteChallenge);
router.post('/verify', auth, challengesController.verifyChallengeCompletion);

// child routes
router.get('/child', auth, challengesController.listChallengesForChild);
router.post('/progress', auth, challengesController.completeChallengeByChild);
router.post('/complete', auth, challengesController.completeChallengeAndAward);
router.get('/dashboard', auth, challengesController.challengesDashboard);

// get specific challenge
router.get('/:challengeId', auth, challengesController.getChallengeById);

module.exports = router;
