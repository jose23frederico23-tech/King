const { handleStudyRequest } = require('../../../backend/study/handlers');

module.exports = (req, res) => handleStudyRequest(req, res, { action: 'generate', kind: 'assessment' });
