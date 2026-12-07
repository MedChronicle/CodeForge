import { defineConfig, mergeConfig, configDefaults } from 'vitest/config';
import viteConfig from './vite.config';

const isCI = Boolean(process.env.CI);

export default defineConfig((env) =>
  mergeConfig(
    // Works whether vite.config exports an object or a (sync or async) function
    typeof viteConfig === 'function' ? viteConfig(env) : viteConfig,
    {
      test: {
        // Environment
        environment: 'jsdom',
        setupFiles: ['./src/test/setup.ts'],
        globals: true,
        css: false,

        // Files
        include: ['src/**/*.{test,spec}.{ts,tsx}'],
        exclude: [...configDefaults.exclude, 'e2e/**'],

        // Isolation: stop state leaking between tests
        clearMocks: true,
        restoreMocks: true,
        unstubEnvs: true,
        unstubGlobals: true,

        // Reliability
        testTimeout: 10_000,
        hookTimeout: 10_000,
        retry: isCI ? 2 : 0,
        allowOnly: !isCI, // fail CI if a stray .only is committed
        sequence: { shuffle: { tests: isCI } }, // expose order dependencies

        // Output
        reporters: isCI
          ? ['default', 'github-actions', ['junit', { outputFile: './reports/junit.xml' }]]
          : ['default'],

        // Coverage (runs with --coverage)
        coverage: {
          provider: 'v8',
          reporter: ['text', 'html', 'lcov'],
          include: ['src/**/*.{ts,tsx}'],
          exclude: [
            'src/**/*.{test,spec}.{ts,tsx}',
            'src/**/*.d.ts',
            'src/test/**',
          ],
          thresholds: {
            lines: 80,
            functions: 80,
            branches: 75,
            statements: 80,
          },
        },
      },
    },
  ),
);
