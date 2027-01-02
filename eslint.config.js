const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  { ignores: ['dist/*', 'admin/dist/*', 'android/*', 'ios/*', 'prototype/*', 'supabase/functions/*', '.expo/*', '.agents/*', '.claude/*'] },
]);
