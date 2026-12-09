/* 精灵物语 · 主线剧情章节（前后端共用）
 * 剧情进度全部从权威存档字段推导：章节解锁条件只看存档，不信任客户端。
 * 已读标记记录在 save.progress.flags，格式为 'story:<id>:read'，由服务端写入并发奖。
 * v2 主流程无第三人称 3D 世界，剧情通过主面板「剧情」入口播放多段对话呈现。 */

import type { SaveData } from './types';
import type { QuestReward } from './quests';

/** 章节解锁条件：文案用于锁定态提示，met 从权威存档判断 */
export interface StoryRequirement {
  text: string;
  met: (save: SaveData) => boolean;
}

export interface StoryChapter {
  id: string;
  stage: number;
  title: string;
  subtitle: string;
  /** 主说话人（对话头像与署名） */
  speaker: string;
  /** NPC 立绘资源（可选，缺省时不显示头像，旧章节优雅降级） */
  portrait?: string;
  /** 对话背景场景插画（可选，缺省用通用渐变） */
  scene?: string;
  /** 多段对话台词，逐句点击推进 */
  lines: string[];
  /** 解锁条件 */
  require: StoryRequirement;
  /** 首次阅读奖励（服务端权威发放，仅一次） */
  reward: QuestReward;
}

/** 已读标记 key */
export const storyFlag = (id: string) => `story:${id}:read`;

/**
 * 主线章节：12 段连贯剧情，与任务链、副本解锁、道馆 BOSS 与世界志呼应。
 * 顺序即主线推进顺序；每章解锁条件只依赖权威存档字段。
 */
export const STORY_CHAPTERS: StoryChapter[] = [
  {
    id: 'awaken', stage: 1,
    title: '第一章 · 青芽的晨光',
    subtitle: '村长 木老',
    speaker: '村长 木老',
    scene: '/art/scene_village.png',
    lines: [
      '天刚亮，青芽村的喷泉就已经响起了水声。',
      '你来了。昨天挑选伙伴时，我看到你眼里的光——和当年的冒险家们一模一样。',
      '精灵不是用来征服的，而是一起长大的伙伴。记住这一点，你的旅途就不会走偏。',
      '村外有片微风草原，那里有野生的焰苗兽。去吧，让我看看你能走多远。'
    ],
    require: { text: '选择初始伙伴后开启', met: (s) => s.progress.flags.includes('story:starter_chosen') },
    reward: { coins: 30 }
  },
  {
    id: 'first_trail', stage: 2,
    title: '第二章 · 踏过草叶',
    subtitle: '向导 小岚',
    speaker: '向导 小岚',
    scene: '/art/scene_grass.png',
    lines: [
      '嘿！这么快就出来了？我还以为你会先在村里转两圈呢。',
      '副本里每点一次「探索」，都可能遇到精灵、捡到道具，也可能什么都没有——这就是冒险。',
      '别急着往深处冲，先把每一步走稳。走满三十步，木老会给你一份小奖励。',
      '对了，遇到野生精灵别慌，先观察它的属性再决定打法。'
    ],
    require: { text: '在副本中探索 5 次后开启', met: (s) => s.profile.steps >= 5 },
    reward: { ball: 3 }
  },
  {
    id: 'first_win', stage: 3,
    title: '第三章 · 第一场胜利',
    subtitle: '村长 木老',
    speaker: '村长 木老',
    scene: '/art/scene_village.png',
    lines: [
      '听说你赢了第一场对战。做得好。',
      '战斗不是比谁的声音大，而是比谁更懂自己的伙伴。属性相克、技能选择、换人时机——每一样都是学问。',
      '赢了别骄傲，输了也别气馁。真正的训练家，是从每一次对战里学到东西的人。',
      '拿着这些活力草，下次战斗会用得上。'
    ],
    require: { text: '赢得 1 场对战解锁', met: (s) => s.profile.wins >= 1 },
    reward: { herb: 3 }
  },
  {
    id: 'bonds', stage: 4,
    title: '第四章 · 收藏的意义',
    subtitle: '向导 小岚',
    speaker: '向导 小岚',
    scene: '/art/scene_meadow.png',
    lines: [
      '哇，你的图鉴已经记录了好几种精灵了！',
      '你知道吗，图鉴不只是名单。每记录一种精灵，就多一分对这片大陆的了解。',
      '有些精灵白天见不到，有些藏在很深的副本里。慢慢找，别急。',
      '等你抓到三种不同的伙伴，再来找我，我有一样东西给你。'
    ],
    require: { text: '捕获 3 种精灵后开启', met: (s) => s.pokedex.caught.length >= 3 },
    reward: { coins: 80, ball: 2 }
  },
  {
    id: 'growth', stage: 5,
    title: '第五章 · 成长的重量',
    subtitle: '村长 木老',
    speaker: '村长 木老',
    scene: '/art/scene_village.png',
    lines: [
      '你的伙伴已经长到十级了。它比你初见时强了太多。',
      '有些精灵在成长到某个阶段会发生变化——长出新的力量，换上新的模样。那叫进化。',
      '但请记住，变强不代表变陌生。它还是那个陪你走过第一片草原的伙伴。',
      '带着这份心意继续前进吧，青芽村永远为你留着灯。'
    ],
    require: { text: '任意伙伴达到 Lv.10 后开启', met: (s) => s.team.some(m => m.level >= 10) },
    reward: { herb: 5, coins: 100 }
  },
  {
    id: 'horizon', stage: 6,
    title: '第六章 · 更远的大陆',
    subtitle: '商店老板 阿布',
    speaker: '商店老板 阿布',
    scene: '/art/scene_sky.png',
    lines: [
      '哟，大冒险家回来了！我看你图鉴都快填满了，事迹都传到我店里来了。',
      '既然你走遍了草原、溪谷和岩洞，是时候听听那些更远地方的故事了。',
      '北方有一片霜寒冰原，终年飘雪，住着披着冰甲的精灵；南方是熔火山地，岩浆裂缝里藏着火系的精灵。',
      '那两条路比你现在走过的一切都险。但以你的本事——嘿，我看好你。',
      '路，就在你脚下。青芽村的补给，随时给你备着。'
    ],
    require: { text: '捕获 12 种精灵后开启', met: (s) => s.pokedex.caught.length >= 12 },
    reward: { coins: 300, ball: 10 }
  },
  {
    id: 'dojo_call', stage: 7,
    title: '第七章 · 雷霆道馆的请帖',
    subtitle: '向导 小岚',
    speaker: '向导 小岚',
    scene: '/art/scene_dojo.png',
    lines: [
      '听说了吗？北边那座雷霆道馆重新开门了！',
      '守关的首领叫霆岳王，身上的岩甲会放电。据说它打到一半会变强，千万要小心。',
      '老馆主说过，能击败它的训练师，才有资格拿到传说中的「雷暴」技能机。',
      '你的伙伴已经长到十级了，去试试吧！我在道馆门口等你。'
    ],
    require: { text: '任意伙伴达到 Lv.10 后开启', met: (s) => s.team.some(m => m.level >= 10) },
    reward: { coins: 150, ball_good: 2 }
  },
  {
    id: 'dojo_triumph', stage: 8,
    title: '第八章 · 雷霆之证',
    subtitle: '道馆馆主 雷老',
    speaker: '道馆馆主 雷老',
    scene: '/art/scene_dojo.png',
    lines: [
      '年轻人，你做到了。连霆岳王都认可了你的力量。',
      '这枚「雷暴」技能机，是我年轻时从雷霆中领悟的秘传，今天起归你了。',
      '但请记住：真正的强大不是收服多少精灵，而是你和伙伴一起走过多少路。',
      '青芽村、草原、冰原、火山、妖精秘境——每一段路，都让你们更接近彼此。',
      '冒险永远不会结束。带上你的伙伴，去更远的地方吧！'
    ],
    require: { text: '击败雷霆道馆首领后开启', met: (s) => s.progress.flags.includes('boss:thunder_dojo:cleared') },
    reward: { coins: 500, ball_best: 3 }
  },
  {
    id: 'ember_call', stage: 9,
    title: '第九章 · 南境的火光',
    subtitle: '向导 小岚',
    speaker: '向导 小岚',
    scene: '/art/scene_volcano.png',
    lines: [
      '雷霆道馆的事之后，我一直惦记着南边那片熔火深渊。',
      '最近那里的火光越来越亮，连夜空都染红了。有旅人说，深处栖息着从未见过的火焰精灵。',
      '更传说有一座熔火道馆，守关者是一只巨大的炎凤——焚天炎帝。',
      '我已经帮你打听到入口了。带上伙伴，去看看吧！'
    ],
    require: { text: '读完雷霆之证后开启', met: (s) => s.progress.flags.includes('story:dojo_triumph:read') },
    reward: { coins: 220, ball_best: 2 }
  },
  {
    id: 'flame_triumph', stage: 10,
    title: '第十章 · 焚天之证',
    subtitle: '道馆馆主 焱老',
    speaker: '道馆馆主 焱老',
    scene: '/art/scene_flame.png',
    lines: [
      '焚天炎帝 收起了烈翼，向你缓缓低下头——它终于认可了新的训练师。',
      '这枚「烈日」技能机藏着我们熔火一脉数十年的心血，今日交付于你。',
      '从青芽村的初遇到雷霆道馆的雷鸣，再到这片熔岩之上的烈焰，你们一同走过了漫长的路。',
      '精灵从不是战胜的对手，而是与你并肩的朋友。心怀这份信念，无论去往哪里都不会迷失。',
      '火种已经交到你手中。去吧，让更多人看见你的光芒！'
    ],
    require: { text: '击败熔火道馆首领后开启', met: (s) => s.progress.flags.includes('boss:flame_dojo:cleared') },
    reward: { coins: 800, ball_best: 5 }
  },
  {
    id: 'fairy_call', stage: 11,
    title: '第十一章 · 花海的低语',
    subtitle: '妖精族守护者 花音',
    speaker: '妖精族守护者 花音',
    portrait: '/art/npc_fairy_elder.png',
    scene: '/art/scene_fairy.png',
    lines: [
      '焚天的火光传到这里时，花海的花苞一夜之间全开了。孩子，那是封印松动的征兆。',
      '妖精族与灵兽族本是一株双生花。很久以前，我们用花、月、星三族的力量维系大陆的平衡。',
      '近来星砂童们夜夜不安，秘境深处的星辉格外刺眼——有东西正在苏醒。',
      '带上妖精球，去秘境看看吧。别用灵兽球对付我的族人，那会让它们难过。',
      '记住：妖精不是战利品，是愿意与你并肩的伙伴。'
    ],
    require: { text: '读完焚天之证后开启', met: (s) => s.progress.flags.includes('story:flame_triumph:read') },
    reward: { coins: 300, fairy_ball_good: 4 }
  },
  {
    id: 'starlight_vow', stage: 12,
    title: '星语之约',
    subtitle: '妖精族守护者 花音',
    speaker: '妖精族守护者 花音',
    portrait: '/art/npc_fairy_elder.png',
    scene: '/art/scene_fairy.png',
    lines: [
      '你带着花神、月神与星神的祝福回来了。整个秘境的花，都在为你盛开。',
      '两座道馆的雷与火，三族妖精的花月星——你让这片大陆久违地完整了一次。',
      '但平衡从不是一劳永逸的事。今天的结束，是明天冒险的起点。',
      '青芽村的灯会一直亮着，秘境的花也会一直开着。无论你走多远，这里永远是你的归处。',
      '去吧，训练家。让更多人知道，精灵与人类可以这样的相处。'
    ],
    require: { text: '读完花海的低语并捕获 3 只妖精族精灵后开启',
      met: (s) => s.progress.flags.includes('story:fairy_call:read')
        && s.pokedex.caught.filter(id => id >= 19 && id <= 27).length >= 3 },
    reward: { coins: 1200, fairy_ball_best: 5 }
  },
  {
    id: 'new_life', stage: 13,
    title: '破壳之日',
    subtitle: '村长 木老',
    speaker: '村长 木老',
    portrait: '/art/npc_fairy_elder.png',
    scene: '/art/scene_village.png',
    lines: [
      '听说你带回了一枚蛋，村里的小孩都跑来围观了。',
      '我年轻时也孵过蛋。那时没有图鉴，只能每天抱着蛋走路，猜壳里到底是谁。',
      '现在你有图鉴、有队伍，也有一群愿意陪你走下去的伙伴——但等待的心情，和从前一模一样。',
      '裂开那一刻，先看见的不是它有多强，而是它正看着你。那份眼神，比任何对战结果都珍贵。',
      '把它编进队伍吧。新的生命，需要一个新的名字和一段新的旅程。'
    ],
    require: { text: '读完星语之约并成功孵化至少 1 枚精灵蛋后开启',
      met: (s) => s.progress.flags.includes('story:starlight_vow:read')
        && s.progress.flags.includes('egg:hatched') },
    reward: { coins: 800, herb: 5 }
  },
  {
    id: 'together_again', stage: 14,
    title: '终章 · 万象同行',
    subtitle: '向导 小岚',
    speaker: '向导 小岚',
    portrait: '/art/npc_fairy_elder.png',
    scene: '/art/scene_sky.png',
    lines: [
      '天空竞技场的公告栏上，你的名字已经被写进本赛季的荣誉榜了。',
      '十场胜利——那可不是靠运气能堆出来的。每次挑战，你都在和自己的极限较量。',
      '还记得你刚到青芽村时，连球都投不准吗？看看现在的你。',
      '精灵蛋会孵出新的伙伴，竞技场会迎来新的对手，明天总会有新的路等着我们。',
      '但不管走多远，记得回头看看——村里的灯、秘境的花、还有一直在这里等你的人。',
      '那么，下一站见，训练家。'
    ],
    require: { text: '读完破壳之日并在天空竞技场累计胜 10 场后开启',
      met: (s) => s.progress.flags.includes('story:new_life:read')
        && (s.arena?.wins || 0) >= 10 },
    reward: { coins: 1500, ball_best: 5 }
  },
  // —— 第三道馆篇章（三关引导 + 馆主决战）——
  {
    id: 'trinity_call', stage: 15,
    title: '第十五章 · 三辉的召唤',
    subtitle: '向导 小岚',
    speaker: '向导 小岚',
    scene: '/art/scene_frost.png',
    lines: [
      '传说大陆尽头有一座第三道馆，馆主守着一种从未见过的力量。',
      '想去那里，得先通过三重试炼：霜寒之境、星陨遗迹、曦光神殿。',
      '每一关的守护者，都是对应进化链的最终形态。听说它们半血时会变身，千万别轻敌。',
      '三关全部通关，道馆的大门才会为你打开。带上最信赖的伙伴，出发吧！'
    ],
    require: { text: '读完终章「万象同行」后开启',
      met: (s) => s.progress.flags.includes('story:together_again:read') },
    reward: { coins: 600, ball_good: 5 }
  },
  {
    id: 'frost_triumph', stage: 16,
    title: '第十六章 · 极昼之证',
    subtitle: '霜寒之境 · 守护者',
    speaker: '霜寒之境的守护者',
    scene: '/art/scene_frost.png',
    lines: [
      '极光在你面前缓缓收拢——极光皇承认了你的力量。',
      '霜寒之境的冰冕，只为能抵御极昼试炼的人点亮。',
      '星陨的轨迹已经指向下一处遗迹，去吧，让三辉重新汇聚。'
    ],
    require: { text: '击败霜寒之境的极光皇后开启',
      met: (s) => s.progress.flags.includes('boss:frost_trial:cleared') },
    reward: { coins: 500, ball_good: 4 }
  },
  {
    id: 'star_dawn', stage: 17,
    title: '第十七章 · 陨星与曦光',
    subtitle: '星陨遗迹 · 守护者',
    speaker: '星陨遗迹的守护者',
    scene: '/art/scene_dawn.png',
    lines: [
      '星陨巨兽化作流光散去，曦光神殿的日轮已在远方升起。',
      '陨星记录着大陆的过去，曦光预示着它的未来。',
      '当霜寒、星陨、曦光三辉齐聚，第三道馆的馆主便会现身。'
    ],
    require: { text: '击败曦光神殿的曦光天马后开启',
      met: (s) => s.progress.flags.includes('boss:dawn_trial:cleared') },
    reward: { coins: 600, ball_best: 3 }
  },
  {
    id: 'trinity_crown', stage: 18,
    title: '终章 · 三辉加冕',
    subtitle: '第三道馆馆主',
    speaker: '第三道馆馆主',
    scene: '/art/scene_trinity.png',
    lines: [
      '三辉圣兽低下头——它终于认可了集齐三种试炼之力的你。',
      '霜寒教会你坚韧，星陨教会你沉稳，曦光教会你希望。',
      '三辉圣兽并非不可战胜，它一直在等一个懂得与精灵同心的训练家。',
      '从青芽村的第一只伙伴，到今日的三辉加冕，你们走过了一整片大陆。',
      '道馆的灯火会为后来者长明。而你的故事，才刚刚写下新的篇章。'
    ],
    require: { text: '击败第三道馆馆主的三辉圣兽后开启',
      met: (s) => s.progress.flags.includes('boss:trinity_dojo:cleared') },
    reward: { coins: 2000, ball_best: 8 }
  }
];

export interface StoryView {
  id: string;
  stage: number;
  title: string;
  subtitle: string;
  speaker: string;
  lines: string[];
  portrait?: string;
  scene?: string;
  unlocked: boolean;
  read: boolean;
  requireText: string;
  reward: QuestReward;
}

/** 计算单章在存档中的视图状态 */
export function storyView(def: StoryChapter, save: SaveData): StoryView {
  return {
    id: def.id, stage: def.stage, title: def.title, subtitle: def.subtitle,
    speaker: def.speaker, lines: def.lines, portrait: def.portrait, scene: def.scene,
    unlocked: def.require.met(save),
    read: save.progress.flags.includes(storyFlag(def.id)),
    requireText: def.require.text,
    reward: def.reward
  };
}

/** 全部章节视图 */
export function allStoryViews(save: SaveData): StoryView[] {
  return STORY_CHAPTERS.map(def => storyView(def, save));
}

/** 已读章节数 */
export function storyReadCount(save: SaveData): number {
  return STORY_CHAPTERS.filter(def => save.progress.flags.includes(storyFlag(def.id))).length;
}

/** 当前可读（已解锁且未读）的下一章，无则返回 null */
export function nextStoryChapter(save: SaveData): StoryView | null {
  return allStoryViews(save).find(v => v.unlocked && !v.read) || null;
}
