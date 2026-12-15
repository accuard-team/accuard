import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'contracts/lib/**',
      'contracts/cache/**',
      'contracts/out/**',
      '.claude/**',
      'apps/site/.next/**',
      'apps/site/out/**',
      'apps/site/next-env.d.ts',
      'apps/site/public/assets/**',
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      eqeqeq: ['error', 'always'],
      'no-eval': 'error',
      'no-implied-eval': 'error',
    },
  },
);
