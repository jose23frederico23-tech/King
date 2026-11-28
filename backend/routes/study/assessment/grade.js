const { handleStudyRequest } = require('../../../study/handlers');

module.exports = (req, res) => handleStudyRequest(req, res, { action: 'grade', kind: 'assessment' });
