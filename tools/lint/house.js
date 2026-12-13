// House lint rules (oxlint JS plugin), loaded by web/vite.config.ts.
//   house/no-class: no classes in TypeScript, ever. Plain objects and closures.

const noClass = {
  meta: {
    type: "problem",
    docs: { description: "Disallow classes; use plain objects and closures" },
  },
  create(context) {
    const report = (node) =>
      context.report({
        node,
        message: "No classes: use plain data and functions, or a closure returning an object.",
      });
    return { ClassDeclaration: report, ClassExpression: report };
  },
};

export default {
  meta: { name: "house" },
  rules: { "no-class": noClass },
};
