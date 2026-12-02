/** @type {import('jest').Config} */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "jsdom",
  roots: ["<rootDir>/src"],
  testMatch: ["**/*.test.ts"],
  setupFilesAfterEnv: ["<rootDir>/src/test-utils/jest.setup.ts"],
  clearMocks: true,
  moduleNameMapper: {
    // Raw ESM .js module ts-jest can't transform — see the stub for details.
    "components/text-input$": "<rootDir>/src/test-utils/mocks/text-input.ts",
  },
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { tsconfig: "tsconfig.jest.json" }],
  },
};
