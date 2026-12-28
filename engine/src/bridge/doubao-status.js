// Doubao's status is human readable and varies by release. Account details
// follow on later lines and must not participate in a status decision.
export function doubaoAuthStatus(code,text){
  if(code===4)return 'signed_out';
  if(code!==0)return 'unknown';
  const lines=String(text??'').replace(/\x1b\[[0-9;]*m/g,'').split(/[\r\n]+/);
  for(const line of lines){
    if(/未登[录陆]|尚未登[录陆]|登[录陆](?:状态|信息|会话|凭证)?(?:已)?(?:过期|失效|失败|无效)|(?:验证|认证)(?:未通过|失败)|未通过验证|(?:会话|凭据|凭证)(?:已)?(?:过期|失效)|请(?:先|重新)登录|not (?:logged|signed) in|signed out|\bunauthenticated\b|login[_ -]required|session expired/i.test(line))return 'signed_out';
    if(/登[录陆]成功|已(?:经)?登[录陆]|会话有效|(?:logged|signed) in|\bauthenticated\b|login successful/i.test(line))return 'signed_in';
  }
  return 'unknown';
}
