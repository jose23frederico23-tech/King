const { handleReferenceUpload } = require('../../study/reference-upload');

module.exports = handleReferenceUpload;
module.exports.config = {
  api: { bodyParser: false }
};
