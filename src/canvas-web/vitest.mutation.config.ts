import { configDefaults, defineConfig, mergeConfig } from "vitest/config";
import base from "./vite.config.ts";

/**
 * Stryker writes every mutant into the code, which makes the built page far larger than the real one.
 * So the tests that build and measure the page stay out of mutation runs (ADR-0147). The unit tests still hold them.
 */
export default defineConfig((env) => mergeConfig(base(env), { test: { exclude: [...configDefaults.exclude, "src/**/*.built.test.ts"] } }));
