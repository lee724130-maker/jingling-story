/* 精灵物语 · 地图配置（前后端共用）
 * 区域一：新手村 qingya —— 无野怪，含村长/商店 NPC、任务板、疗伤石碑、通向上方草原的出口
 * 区域二：大草原 grassland —— 副本式野外区，只有这里刷野怪，出口回新手村
 * 地图字符：# 树/墙(不可走) ~ 水(不可走) . 草地 = 建筑/广场 S 出生点 H 疗伤石碑
 *           E 区域出口 N NPC交互点 B 任务板 P 商店 */
import type { ElementType } from './types';

export type MapId = 'qingya' | 'grassland';

export interface NpcDef {
  id: string;
  name: string;
  role: 'elder' | 'shop' | 'questboard' | 'sign';
  x: number;   // 格子列
  y: number;   // 格子行
  lines: string[];  // 对话内容（elder 的首段引导）
}

export interface ExitDef {
  x: number; y: number;
  to: MapId;
  spawn: { x: number; y: number };  // 切换后的落点格子
  label: string;
}

export interface MapDef {
  id: MapId;
  name: string;
  grid: string[];
  wilds: boolean;      // 是否生成野怪
  exits: ExitDef[];
  npcs: NpcDef[];
  groundColor: string; // 3D 地面底色
  treeCount: number;   // 3D 程序化树数量
}

/** 新手村：开阔、少障碍，基础设施齐全 */
const QINGYA_GRID = [
  '####################',
  '#.........#........#',
  '#..===....#...===..#',
  '#..===........===..#',
  '#..................#',
  '#....P......N......#',   // P 商店老板(第5列) N 村长(第13列)
  '#..................#',
  '#......S...........#',   // S 出生点
  '#..................#',
  '#....N........B....#',   // N 向导NPC B 任务板
  '#..................#',
  '#..........H.......#',   // H 疗伤石碑
  '#........E.........#',   // E 通向大草原的出口（地图上方区域）
  '####################'
];

/** 大草原：副本野外区，野怪游荡，出口回村 */
const GRASSLAND_GRID = [
  '####################',
  '#......#####.......#',
  '#......#...#...~~..#',
  '#..==..#...#...~~..#',
  '#..==......#.......#',
  '#..==..#####...##..#',
  '#......#...#...##..#',
  '#..S...#...#.......#',   // S 从新手村进入的落点
  '#......#...#..==...#',
  '#..~~..#...#..==...#',
  '#..~~......#..==...#',
  '#......#####.......#',
  '#...........E......#',   // E 返回新手村的出口
  '####################'
];

export const MAPS: Record<MapId, MapDef> = {
  qingya: {
    id: 'qingya', name: '青芽村 · 新手村', grid: QINGYA_GRID,
    wilds: false,
    exits: [{ x: 9, y: 12, to: 'grassland', spawn: { x: 3, y: 7 }, label: '前往 大草原' }],
    npcs: [
      { id: 'elder', name: '村长 木老', role: 'elder', x: 13, y: 5,
        lines: ['欢迎来到青芽村，年轻的冒险家。', '在踏上旅途之前，先选一只精灵伙伴吧。'] },
      { id: 'shop', name: '商店老板 阿布', role: 'shop', x: 5, y: 5,
        lines: ['欢迎光临！灵兽球、活力草，要什么随便挑。'] },
      { id: 'guide', name: '向导 小岚', role: 'sign', x: 5, y: 9,
        lines: ['村子上方的出口通往大草原，那里有野生精灵。', '想抓精灵记得先来商店买灵兽球哦！'] },
      { id: 'board', name: '冒险任务板', role: 'questboard', x: 14, y: 9,
        lines: ['这里张贴着冒险者们的任务委托。'] }
    ],
    groundColor: '#8fce74', treeCount: 26
  },
  grassland: {
    id: 'grassland', name: '大草原 · 野外区', grid: GRASSLAND_GRID,
    wilds: true,
    exits: [{ x: 12, y: 12, to: 'qingya', spawn: { x: 8, y: 7 }, label: '返回 青芽村' }],
    npcs: [],
    groundColor: '#6cbf5a', treeCount: 90
  }
};

/** 初始三选一主宠（火/水/木三系初始） */
export const STARTER_CHOICES: { species: number; name: string; type: ElementType; desc: string }[] = [
  { species: 1, name: '焰苗兽', type: 'fire', desc: '额头的小火苗会随情绪摇曳。焰系初始伙伴。' },
  { species: 3, name: '潮泡兽', type: 'water', desc: '背上驮着一颗装满泉水的泡泡。潮系初始伙伴。' },
  { species: 5, name: '木芽兽', type: 'wood', desc: '头顶的嫩芽晒足阳光会舒展。木系初始伙伴。' }
];

/** 商店商品（服务端权威定价）：6 种球 + 回复/精力/状态道具 + 技能机 + 方向C 成长道具 */
export const SHOP_ITEMS: Record<string, { name: string; price: number }> = {
  ball: { name: '普通灵兽球', price: 20 },
  ball_good: { name: '高级灵兽球', price: 45 },
  ball_best: { name: '顶级灵兽球', price: 90 },
  fairy_ball: { name: '普通妖精球', price: 25 },
  fairy_ball_good: { name: '高级妖精球', price: 55 },
  fairy_ball_best: { name: '顶级妖精球', price: 110 },
  herb: { name: '活力草（50%）', price: 15 },
  herb_small: { name: '小型活力草（回50）', price: 12 },
  herb_medium: { name: '中型活力草（回100）', price: 22 },
  herb_large: { name: '大型活力草（回200）', price: 40 },
  energy_small: { name: '小型精力草（补5）', price: 18 },
  energy_medium: { name: '中型精力草（补10）', price: 32 },
  energy_large: { name: '大型精力草（补20）', price: 58 },
  cure_poison: { name: '解毒草（解中毒）', price: 20 },
  cure_paralysis: { name: '舒筋草（解麻痹）', price: 28 },
  cure_sleep: { name: '醒神草（解睡眠）', price: 24 },
  tm_ember: { name: '技能机·火星', price: 120 },
  tm_bubble: { name: '技能机·水泡', price: 120 },
  tm_vine: { name: '技能机·藤鞭', price: 120 },
  tm_spark: { name: '技能机·电光', price: 120 },
  tm_rockfall: { name: '技能机·落石', price: 120 },
  tm_gust: { name: '技能机·风刃', price: 120 },
  tm_blaze: { name: '技能机·烈焰', price: 260 },
  tm_surge: { name: '技能机·洪流', price: 260 },
  tm_bolt: { name: '技能机·雷击', price: 260 },
  tm_heal: { name: '技能机·回春', price: 300 },
  tm_thunderstorm: { name: '技能机·雷暴（稀有）', price: 520 },
  tm_quake: { name: '技能机·地动', price: 380 },
  tm_solarflare: { name: '技能机·烈日（稀有）', price: 620 },
  tm_fireblade: { name: '技能机·炎刃', price: 380 },
  reroll_stone: { name: '洗练石（重算 IV）', price: 180 },
  ability_capsule: { name: '特性胶囊（切换特性）', price: 260 },
  forget_stone: { name: '遗忘石（回忆初始技能）', price: 160 },
  warm_stone: { name: '暖石（蛋孵化+3步）', price: 48 },
  bond_snack: { name: '精灵零食（喂食羁绊+12）', price: 60 }
};

export function isMapId(v: string): v is MapId { return v === 'qingya' || v === 'grassland'; }
