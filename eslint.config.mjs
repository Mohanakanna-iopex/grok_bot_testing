import nextConfig from 'eslint-config-next';

const config = [
  ...nextConfig,
  {
    rules: {
      'react/no-danger': 'error',
    },
  },
  {
    ignores: ['coverage/**', 'test/**', 'app.js'],
  },
];

export default config;
