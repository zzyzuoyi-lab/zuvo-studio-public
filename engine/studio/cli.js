// Fixed IDs shared by the Studio picker and the local proposal endpoint.
export const cliProviders = {
  doubao: { name:'豆包 CLI', command:'doubao', pkg:'@bytedance/doubao-cli' },
  workbuddy: { name:'腾讯 WorkBuddy CLI', command:'codebuddy', pkg:'@tencent-ai/codebuddy-code' },
};
export const isCli = provider => typeof provider === 'string' && Object.hasOwn(cliProviders,provider);
export const usesReview = provider => provider === 'api' || isCli(provider);
export const cliOptions = Object.entries(cliProviders).map(([id,cli])=>'<option value="'+id+'">'+cli.name+'</option>').join('');
