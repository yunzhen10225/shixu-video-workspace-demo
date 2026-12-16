// Only navigate to existing views or open a form. Writes and model calls keep their own confirmation.
const actions={
 home:['工作台','data-route="home"'],
 tasks:['作品任务','data-route="tasks"'],
 diagnosis:['复盘与诊断','data-route="diagnosis"'],
 studio:['拆解与复刻','data-route="studio"'],
 library:['素材库','data-route="library"'],
 methods:['方法库','data-route="methods"'],
 models:['模型与用量','data-route="models"'],
 feishu:['飞书连接','data-route="settings" data-section="feishu"'],
 settings:['设置','data-route="settings" data-section="local"'],
 product:['新建产品','data-new-product'],
 snapshot:['记录发布数据','data-action="snapshot"'],
 asset:['导入素材','data-action="import"'],
 score:['脚本盲评','data-home-module="score"'],
 search:['搜索工作台','data-ux="search"']
};
const targets=[
 ['home',/^(?:首页|工作台)$/],['tasks',/^(?:作品|作品任务|作品列表|我的作品|任务列表)$/],
 ['studio',/^(?:视频复刻|复刻视频|拆解与复刻|复刻|复刻工具)$/],['diagnosis',/^(?:复盘页|复盘与诊断|诊断页)$/],
 ['library',/^(?:我的)?素材库$/],['methods',/^(?:方法库|知识库)$/],
 ['models',/^(?:我的|本月)?(?:模型与用量|模型管理|模型用量|用量|额度|API管理|API用量|用量明细)$/i],
 ['feishu',/^(?:连接|接入|设置|配置|绑定)?飞书(?:机器人|连接|设置|接入|配置)?$/],
 ['settings',/^(?:系统)?设置$/],['product',/^(?:新建|创建|添加)(?:一个)?(?:新)?产品$/],
 ['asset',/^(?:上传|导入|添加)(?:视频|图片)?素材$/],['snapshot',/^(?:记录|补录|填写|登记|添加)(?:发布|视频)数据$/],
 ['score',/^(?:脚本盲评|盲评脚本|脚本评分)$/],['search',/^搜索工作台$/]
];
export function workspaceAction(input){
 const q=String(input||'').trim().replace(/\s+/g,'').replace(/^(?:请)?(?:帮我|带我|我想)?(?:去|打开|看看|进入|查看|回到|查一下|查查|前往)?/,'').replace(/(?:入口|在哪儿?|在哪里|怎么进)?[。？?！!]*$/,'');
 return targets.find(([,pattern])=>pattern.test(q))?.[0]||null;
}
export function workspaceButton(key){
 const [title,attrs]=actions[key];
 return `<button type="button" class="btn small" ${attrs}>${title}</button>`;
}
export const pageActions={
 home:['product','asset','snapshot'],tasks:['product','score','search'],studio:['asset','library'],
 library:['asset','studio'],methods:['search','tasks'],diagnosis:['snapshot','tasks'],
 settings:['feishu','models'],models:['feishu','settings'],assistant:['product','asset','snapshot','models']
};
