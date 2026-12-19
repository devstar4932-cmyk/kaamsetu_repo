import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'mobile-react-native/**/*', 'backend-springboot/**/*', 'admin-web/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
