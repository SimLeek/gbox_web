/* npm run lint: unused and undefined names, and a few likely bugs, in the JS and the page's script */
"use strict";
const html = require("eslint-plugin-html");
const globals = require("globals");

const rules = {
  "no-unused-vars": ["error", {args: "after-used", caughtErrors: "none"}],
  "no-undef": "error",
  "no-redeclare": "error",
  "no-dupe-keys": "error",
  "no-unreachable": "error",
  "no-self-assign": "error",
  "no-constant-condition": ["error", {checkLoops: false}],
  "eqeqeq": ["error", "smart"]
};

module.exports = [
  {ignores: ["node_modules/", "split_ring_parts_out/", "lean/", "bend/", "docs/"]},
  /* the page and the modules it loads (they also export for node) */
  {
    files: ["lib/**/*.js", "split_ring/**/*.js", "planetary/**/*.js", "bevel/**/*.js", "joint/**/*.js", "**/*.html"],
    plugins: {html},
    languageOptions: {ecmaVersion: 2022, sourceType: "script",
                      globals: {...globals.browser, module: "writable", require: "readonly", THREE: "readonly", fflate: "readonly"}},
    rules
  },
  /* tests, tools and this file run in node only */
  {files: ["tests/**/*.js", "tools/**/*.js", "eslint.config.js"], languageOptions: {ecmaVersion: 2022, sourceType: "commonjs", globals: {...globals.node}}, rules}
];
