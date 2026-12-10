// The React layer runs once per platform (see jest.config.js) and both runs
// snapshot the same tests. Each platform keeps its own snapshot file
// (`*.ios.snap`, `*.android.snap`), so `-u` in one run never drops the other
// platform's snapshots as obsolete.
const path = require("path");

const PLATFORMS = ["ios", "android"];

module.exports = function makeSnapshotResolver(platform) {
  return {
    resolveSnapshotPath: (testPath, snapshotExtension) =>
      path.join(
        path.dirname(testPath),
        "__snapshots__",
        `${path.basename(testPath)}.${platform}${snapshotExtension}`,
      ),
    // Map either platform's file back to its test, so neither run reports
    // the other's file as obsolete.
    resolveTestPath: (snapshotPath, snapshotExtension) => {
      let name = path.basename(snapshotPath, snapshotExtension);
      const suffix = PLATFORMS.map((p) => `.${p}`).find((s) => name.endsWith(s));
      if (suffix) name = name.slice(0, -suffix.length);
      return path.join(path.dirname(path.dirname(snapshotPath)), name);
    },
    testPathForConsistencyCheck: "some/__tests__/example-test.tsx",
  };
};
