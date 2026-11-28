const { handleReferenceUpload } = require('../../backend/study/reference-upload');

module.exports = handleReferenceUpload;
module.exports.config = {
  api: { bodyParser: false }
};
