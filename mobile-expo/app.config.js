// Expo account switch: the same Neon City shell can be built/uploaded to either linked account.
// EXPO_ACCOUNT=stellarfirm.ai (default) or EXPO_ACCOUNT=stellarfirm-ai.
const ACCOUNTS = {
  'stellarfirm.ai': {
    owner: 'stellarfirm.ai',
    projectId: '2f927f90-aff3-446a-bd2d-df355fb5f4c1',
  },
  'stellarfirm-ai': {
    owner: 'stellarfirm-ai',
    projectId: 'dce170f6-5c3f-4f42-bd40-773cfb865cda',
  },
};

module.exports = ({ config }) => {
  const name = process.env.EXPO_ACCOUNT || 'stellarfirm.ai';
  const account = ACCOUNTS[name];
  if (!account) {
    throw new Error(`Unknown EXPO_ACCOUNT "${name}". Use one of: ${Object.keys(ACCOUNTS).join(', ')}`);
  }
  return {
    ...config,
    owner: account.owner,
    extra: {
      ...(config.extra || {}),
      eas: {
        ...(config.extra?.eas || {}),
        projectId: account.projectId,
      },
    },
  };
};
