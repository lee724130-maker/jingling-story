/* 精灵物语 · 世界志设定图鉴（前后端共用只读数据）
 * 条目解锁条件全部从权威存档字段推导，与主线进度 / 图鉴 / BOSS 首通挂钩。
 * 世界志不发放奖励、不写存档，纯展示：客户端只用于决定条目是否可见。 */

import type { SaveData } from './types';

export type LoreCategory = 'place' | 'people' | 'species' | 'lore';

export interface LoreRequirement {
  text: string;
  met: (save: SaveData) => boolean;
}

export interface LoreEntry {
  id: string;
  category: LoreCategory;
  title: string;
  subtitle: string;
  icon: string;
  /** 插画资源（复用现有场景图，缺省用分类色块） */
  art?: string;
  /** 正文章节，每段一个段落 */
  paragraphs: string[];
  require: LoreRequirement;
}

export const LORE_CATEGORIES: Record<LoreCategory, { name: string; icon: string; color: string }> = {
  place:   { name: '地域', icon: '⛰', color: '#4fb05a' },
  people:  { name: '人物', icon: '♟', color: '#5c72d6' },
  species: { name: '族群', icon: '✦', color: '#7d6cc9' },
  lore:    { name: '传说', icon: '✧', color: '#b8801a' }
};

const flag = (s: SaveData, f: string) => s.progress.flags.includes(f);
const caughtRace = (s: SaveData, min: number, max: number) =>
  s.pokedex.caught.filter(id => id >= min && id <= max).length;

/** 世界志条目：随主线推进逐步解锁，12 条覆盖全部世界观骨架 */
export const LORE_ENTRIES: LoreEntry[] = [
  {
    id: 'qingya', category: 'place', title: '青芽村', subtitle: '一切开始的地方', icon: '⌂',
    art: '/art/scene_village.png',
    paragraphs: [
      '坐落在大陆东端的村落，村口有一座常年作响的喷泉。村长木老说，喷泉的水脉连接着地下的精灵灵脉，所以这里的精灵格外亲人。',
      '村里的商店由阿布经营，他走南闯北，货架上总摆着 外乡人才见得到的东西。青芽村的人相信：只要灯还亮着，冒险家就总会回来。'
    ],
    require: { text: '选择初始伙伴后解锁', met: s => flag(s, 'story:starter_chosen') }
  },
  {
    id: 'meadow', category: 'place', title: '微风草原', subtitle: '新手的训练场', icon: '❋',
    art: '/art/scene_meadow.png',
    paragraphs: [
      '青芽村外的一片开阔草野，风和日丽时能看到焰苗兽在草丛间追逐。这里是每一位训练家踏出的第一步。',
      '木老常说：别小看草原。能在这里把基础打稳的人，走多远都不会慌。'
    ],
    require: { text: '完成第一章「青芽的晨光」后解锁', met: s => flag(s, 'story:awaken:read') }
  },
  {
    id: 'thunder_dojo', category: 'place', title: '雷霆道馆', subtitle: '北境的试炼场', icon: 'ϟ',
    art: '/art/scene_dojo.png',
    paragraphs: [
      '建在北境雷纹台上的古老道馆，馆主雷老年轻时曾以一己之力抵挡过一场持续三日的雷暴。',
      '道馆的守护神是霆岳王，岩甲缝隙间流淌着电纹。它在半血时会召来雷云，进入狂暴形态——这是每一位挑战者都必须跨越的坎。'
    ],
    require: { text: '击败雷霆道馆首领后解锁', met: s => flag(s, 'boss:thunder_dojo:cleared') }
  },
  {
    id: 'flame_dojo', category: 'place', title: '熔火道馆', subtitle: '南境的火焰圣殿', icon: '▲',
    art: '/art/scene_flame.png',
    paragraphs: [
      '熔火深渊深处的道馆，以地火为灯、以岩浆为护城河。馆主焱老一脉守护着炎凤的火种已有数十年。',
      '守护神焚天炎帝展开双翼时，如烈焰遮蔽半空。半血时它会进入焚天形态，把整座道馆化作熔炉。'
    ],
    require: { text: '击败熔火道馆首领后解锁', met: s => flag(s, 'boss:flame_dojo:cleared') }
  },
  {
    id: 'fairy_sanctuary', category: 'place', title: '妖精秘境', subtitle: '花月星三族的家', icon: '✿',
    art: '/art/scene_fairy.png',
    paragraphs: [
      '被花海包围的隐秘之地，妖精族的花、月、星三支在这里世代栖息。 普通灵兽球对妖精族效果有限，妖精球才是与他们相识的正确方式。',
      '秘境深处有一株双生花：花与月开在一侧，星开在另一侧。花音说，双生花一旦凋零，大陆的平衡就会动摇。'
    ],
    require: { text: '读完第十一章「花海的低语」后解锁', met: s => flag(s, 'story:fairy_call:read') }
  },
  {
    id: 'elder_mu', category: 'people', title: '村长 木老', subtitle: '青芽村的引路人', icon: '♟',
    paragraphs: [
      '青芽村的村长，年轻时也曾是走遍大陆的训练家。他把经验都留给了后来者，说话总带着让人安心的慢节奏。',
      '「精灵不是用来征服的，而是一起长大的伙伴。」这是他对每一位初出茅庐的训练家说的第一句话。'
    ],
    require: { text: '完成第一章「青芽的晨光」后解锁', met: s => flag(s, 'story:awaken:read') }
  },
  {
    id: 'guide_xiaolan', category: 'people', title: '向导 小岚', subtitle: '永远在路上的少女', icon: '➤',
    paragraphs: [
      '青芽村最闲不住的向导，总在各个副本入口出现。她精通探索的门道，也乐于把情报免费送给新人。',
      '小岚说她的梦想是走遍每一张地图，把见到的精灵都记进自己的手账——虽然她的手账常常被雨淋湿。'
    ],
    require: { text: '完成第二章「踏过草叶」后解锁', met: s => flag(s, 'story:first_trail:read') }
  },
  {
    id: 'shopkeeper_abu', category: 'people', title: '商店老板 阿布', subtitle: '走南闯北的商人', icon: '◇',
    paragraphs: [
      '青芽村商店的老板，脖子上总挂着一枚旧罗盘。年轻时他跟随商队穿越冰原与火山，带回许多稀有的道具。',
      '阿布有一句口头禅：「有多少钱办多少事，但别让伙伴饿着。」——所以他的活力草总是卖得最便宜。'
    ],
    require: { text: '完成第六章「更远的大陆」后解锁', met: s => flag(s, 'story:horizon:read') }
  },
  {
    id: 'guardian_huayin', category: 'people', title: '妖精族守护者 花音', subtitle: '双生花的看护人', icon: '✿',
    art: '/art/npc_fairy_elder.png',
    paragraphs: [
      '妖精族花支的守护者，银紫长发，手持一朵会发光的晶花。她照看秘境的双生花已有上百年，见证过花、月、星三族的兴衰。',
      '花音说话轻柔，却从不回避真相。她告诉训练家：妖精不是战利品，是愿意与你并肩的伙伴。'
    ],
    require: { text: '读完第十一章「花海的低语」后解锁', met: s => flag(s, 'story:fairy_call:read') }
  },
  {
    id: 'beast_race', category: 'species', title: '灵兽族', subtitle: '与你并肩的毛茸茸伙伴', icon: '❖',
    paragraphs: [
      '大陆上分布最广的精灵族群，从焰苗兽到焚天炎帝，共 15 种。灵兽族天性亲近人类，是训练家最忠实的战友。',
      '灵兽球系对灵兽族有完全的捕获力；错用妖精球，概率会降到六成。'
    ],
    require: { text: '捕获 3 只精灵后解锁', met: s => s.pokedex.caught.length >= 3 }
  },
  {
    id: 'fairy_race', category: 'species', title: '妖精族', subtitle: '花、月、星三支', icon: '✦',
    art: '/art/scene_fairy.png',
    paragraphs: [
      '妖精秘境特有的族群，按形态分为花苞仙一脉（木）、月露灵一脉（潮）、星砂童一脉（雷），每支各有三段进化。',
      '妖精族听得懂花开的声响，也记得每一次善意的靠近。想与他们结伴，请用妖精球——那是对他们尊重的证明。'
    ],
    require: { text: '捕获 1 只妖精族精灵后解锁', met: s => caughtRace(s, 19, 27) >= 1 }
  },
  {
    id: 'twin_flower', category: 'lore', title: '双生花的传说', subtitle: '维系大陆平衡的古老约定', icon: '✧',
    art: '/art/title_bg.png',
    paragraphs: [
      '传说很久以前，花、月、星三族与灵兽族同根而生，共同维系着大陆的灵脉平衡。那株连接一切的花，被称为双生花。',
      '当两座道馆的雷与火同时平息，三族妖精重新聚首，双生花便会再度盛开。花音相信，那一天已经不远了。'
    ],
    require: { text: '读完终章「群星之约」后解锁', met: s => flag(s, 'story:starlight_vow:read') }
  }
];

export interface LoreView extends LoreEntry {
  unlocked: boolean;
}

export function loreViews(save: SaveData): LoreView[] {
  return LORE_ENTRIES.map(e => ({ ...e, unlocked: e.require.met(save) }));
}

export function loreUnlockCount(save: SaveData): number {
  return LORE_ENTRIES.filter(e => e.require.met(save)).length;
}
