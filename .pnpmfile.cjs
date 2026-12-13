// openapi-typescript drives the TypeScript compiler's JS API, which TS 7
// (the Go port) does not ship. Give it a TS 5 of its own, as a plain
// dependency, while the project itself type-checks with TS 7.
module.exports = {
  hooks: {
    readPackage(pkg) {
      if (pkg.name === 'openapi-typescript') {
        delete pkg.peerDependencies?.typescript;
        pkg.dependencies = { ...pkg.dependencies, typescript: '~5.9.3' };
      }
      return pkg;
    },
  },
};
