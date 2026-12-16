import {database,mapping,validMember} from './center.mjs';
export function botSettings(env=process.env){
  const appId=env.FEISHU_APP_ID||'cli_aa607fe9ce385cb1';
  const valid=/^cli_[a-zA-Z0-9]+$/.test(appId);
  const members=mapping(env.SHIXU_FEISHU_MEMBERS);
  const config={appId,secret:env.FEISHU_APP_SECRET,verificationToken:env.FEISHU_VERIFICATION_TOKEN,encryptKey:env.FEISHU_ENCRYPT_KEY};
  const ready=!!(valid&&env.FEISHU_APP_ID&&config.secret&&config.verificationToken&&config.encryptKey&&
    env.FEISHU_TENANT_KEY&&database(env).ready&&Object.entries(members).some(([k,v])=>/^ou_[\w-]+$/.test(k)&&validMember(v)));
  return {config,members,ready,link:valid?'https://applink.feishu.cn/client/bot/open?appId='+appId:''};
}
