// Platform file names would resolve to themselves under the RN preset; keep the base name distinct.
module.exports = require("./makeSnapshotResolver")("android");
