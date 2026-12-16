import test from 'node:test';
import assert from 'node:assert/strict';
import {parseProductRequest as parse} from '../public/product-brief.js';

test('飞书和网页用相同商品名、原始需求和脚本规格', () => {
  const brief='新品：可折叠宠物饮水碗，面向美国 TikTok，先调研再写 15 秒英文脚本';
  assert.deepEqual(parse(brief), {
    title:'可折叠宠物饮水碗', brief, market:'美国', platform:'TikTok',
    creative_requirements:{language:'en-US', max_duration_seconds:15, max_wpm:180}
  });
  for (const request of ['我有一个新品叫旅行收纳袋，帮我做调研再出脚本','给旅行收纳袋先做调研再写脚本','新品 旅行收纳袋','请帮我为旅行收纳袋做市场调研，再写一条脚本']) {
    assert.equal(parse(request)?.title, '旅行收纳袋',request);
    assert.equal(parse(request)?.brief,request);
  }
});

test('保留多行原文和商品型号，显式指定优先于默认参数', () => {
  const brief='  新品：「USB-C 65W 充电头」\n市场：日本\n平台：Instagram Reels\n用英文写３０秒脚本，先调研一下，150 WPM  ';
  assert.deepEqual(parse(brief),{
    title:'USB-C 65W 充电头',brief,market:'日本',platform:'Instagram',
    creative_requirements:{language:'en-US', max_duration_seconds:30, max_wpm:150}
  });
  const chinese=parse('新品：防漏壶，英国 YouTube，先调研再写20s中文脚本');
  assert.equal(chinese.market,'英国');
  assert.equal(chinese.platform,'YouTube');
  assert.equal(chinese.creative_requirements.language,'zh-CN');
  assert.equal(chinese.creative_requirements.max_duration_seconds,20);
  assert.equal(parse('新品 收纳盒').creative_requirements.max_duration_seconds,15);
});

test('飞书新品保留中英文款名，商品页和买家原话只作为材料，不参与意图或参数判断',()=>{
  const brief = [
    '新品：Kurgo Collaps-A-Bowl 折叠宠物碗，面向美国 TikTok，先调研再写 15 秒英文脚本。',
    '商品页：https://example.com/jp/instagram?lang=zh-CN',
    '用户评论：不要写脚本。日本用户说只调研，30 秒中文？'
  ].join('\n');
  assert.deepEqual(parse(brief),{
    title:'Kurgo Collaps-A-Bowl 折叠宠物碗',brief,market:'美国',platform:'TikTok',
    creative_requirements:{language:'en-US',max_duration_seconds:15,max_wpm:180}
  });
  const britannia = parse('新品：宠物碗，英国 Instagram\nhttps://example.com/us/tiktok\n用户评论：只调研');
  assert.equal(britannia.title, '宠物碗');
  assert.equal(britannia.market, '英国');
  assert.equal(britannia.platform, 'Instagram');
  assert.equal(parse('新品：https://example.com/us/tiktok'),null);
  assert.equal(parse('新品：宠物碗\nhttps://example.com/us/tiktok\n只调研'),null);
});

test('拒绝单阶段、查询、否定及不明确的输入，防止无意中调用两轮模型',()=>{
  for (const text of [
    null, {}, '', '什么是新品', '新品是什么', '现有作品查询', '查看新品进度', '新品怎么写脚本？',
    '只调研','不要写脚本', '给杯子做调研','给杯子写脚本','给杯子做调研，先不要写脚本',
    '新品：杯子，只做市场调研','新品：杯子，写一条脚本','新品：杯子，先调研，不要给我写脚本',
    '新品','新品：','新品：…','新品：先做调研再写脚本','新品：\n市场：美国\n平台：TikTok',
    '给这个先调研再写脚本', '帮我给这款新品做调研再写脚本', '帮我给现有作品做调研再写脚本', '这个新品值得先调研再写脚本吗？',
    '新品：笔架，先调研再写 500 秒脚本','新品：笔架，0 秒', '新品：灯架，300 WPM'
  ]) assert.equal(parse(text), null, String(text));
});
