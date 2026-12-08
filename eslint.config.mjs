import nextConfig from 'eslint-config-next';

const config = [
  ...nextConfig,
  {
    rules: {
      'react/no-danger': 'error',
    },
  },
  {
    ignores: ['coverage/**', 'out/**', '.next/**', 'playwright-report/**', 'test-results/**', 'blob-report/**'],
  },
];

export default config;
