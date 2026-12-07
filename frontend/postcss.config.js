const isProduction = process.env.NODE_ENV === 'production';

export default {
  plugins: {
    // Order matters: nesting must come before tailwindcss
    'tailwindcss/nesting': {},
    tailwindcss: {},

    // Converts newer CSS features for older browsers (includes autoprefixer)
    'postcss-preset-env': {
      stage: 2,
      features: {
        // Already handled by tailwindcss/nesting
        'nesting-rules': false,
      },
    },

    // Production-only minification
    ...(isProduction ? { cssnano: { preset: 'default' } } : {}),
  },
};
